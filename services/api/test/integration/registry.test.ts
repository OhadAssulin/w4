import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { decodeJwt } from "jose";
import { AgentRecord, CapabilityManifest } from "@w4/events";
import { seedRegistry } from "../../src/seed/index.js";
import { call, createHarness, resetDatabase, SECRETS, signUp, type Harness, type TestUser } from "../helpers.js";

let h: Harness;
let dev: TestUser;
let other: TestUser;
const gateway = { authorization: `Bearer ${SECRETS.GATEWAY_SHARED_SECRET}` };

beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());
beforeEach(async () => {
  await resetDatabase(h.sql);
  dev = await signUp(h, "dev@example.com");
  other = await signUp(h, "other@example.com");
});

const sdkAgent = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: "Acme Travel",
  tagline: "Plans trips",
  publisher: { name: "Acme", verified: true },
  runtime: { type: "sdk" },
  ...extra,
});

/** Publishes a few agents the way any developer would. */
async function publishSome() {
  const agent = (id: string, name: string, extra: Record<string, unknown> = {}) =>
    call(h.app, "POST", "/developer/agents", { token: dev.token, body: { ...sdkAgent(id), name, ...extra } });
  await agent("noa", "Noa", { tagline: "Compares options for you", category: "personal" });
  await agent("dana", "Dana", { tagline: "Contract reviews in plain language", category: "work", pricing: { type: "subscription", amount: 800, period: "month", label: "whatever" } });
  await agent("itai", "Itai", { tagline: "Tracks decisions and owners", category: "work" });
}

describe("catalog", () => {
  it("ships no agents of its own: everything in the store is published by a developer", async () => {
    expect((await call(h.app, "GET", "/agents")).body).toEqual([]);
    await publishSome();
    const res = await call(h.app, "GET", "/agents");
    expect(res.body.map((a) => a.id).sort()).toEqual(["dana", "itai", "noa"]);
    for (const agent of res.body) {
      const record = AgentRecord.parse(agent);
      expect(record).toMatchObject({ firstParty: false, ownerId: dev.userId, publisher: { verified: false } });
      expect(record.mxid).toBe(`@agent-${record.id}:w4.test`);
    }
    // Paid listings get the canonical label for their price.
    expect(res.body.find((a) => a.id === "dana")?.pricing).toMatchObject({ type: "subscription", amount: 800, period: "month", label: "$8/month" });
  });

  it("filters by category and text", async () => {
    await publishSome();
    expect((await call(h.app, "GET", "/agents?category=work")).body.map((a) => a.id).sort()).toEqual(["dana", "itai"]);
    expect((await call(h.app, "GET", "/agents?q=contract")).body.map((a) => a.id)).toEqual(["dana"]);
    expect((await call(h.app, "GET", "/agents?category=nope")).status).toBe(400);
  });

  it("serves agents by id and mxid, and capabilities without secrets", async () => {
    await publishSome();
    expect((await call(h.app, "GET", "/agents/noa")).body.name).toBe("Noa");
    expect((await call(h.app, "GET", `/agents/by-mxid/${encodeURIComponent("@agent-dana:w4.test")}`)).body.id).toBe("dana");
    expect((await call(h.app, "GET", `/agents/by-mxid/${encodeURIComponent("@agent-dana:elsewhere.org")}`)).status).toBe(404);
    const caps = await call(h.app, "GET", "/capabilities");
    expect(caps.body.map((c) => c.id).sort()).toEqual(["calendar-planner", "markets", "price-history", "web-research"]);
    for (const cap of caps.body) CapabilityManifest.parse(cap);
  });

  it("retires agents W4 used to run itself, and never hands out their ids", async () => {
    await h.sql`
      insert into agents (id, manifest, name, category, visibility, runtime_type, first_party)
      values ('scout', ${h.sql.json({ ...sdkAgent("scout"), name: "Scout" } as never)}, 'Scout', 'personal', 'public', 'hosted', true)`;
    expect((await seedRegistry(h.sql)).retired).toBe(1);
    await seedRegistry(h.sql);
    expect((await call(h.app, "GET", "/agents")).body).toEqual([]);
    expect((await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("scout") })).status).toBe(409);
  });
});

describe("installs", () => {
  it("new accounts start with no agents; people add and remove the ones they want", async () => {
    await publishSome();
    expect((await call(h.app, "GET", "/me/agents", { token: other.token })).body).toEqual([]);
    const installed = await call(h.app, "POST", "/me/agents/noa/install", { token: other.token });
    expect((installed.body.agent as { installs: number }).installs).toBe(2);
    expect(installed.body.install).toMatchObject({ agentId: "noa", status: "active", plan: null });
    expect((await call(h.app, "GET", "/me/agents", { token: other.token })).body.map((a) => a.id)).toEqual(["noa"]);
    await call(h.app, "DELETE", "/me/agents/noa/install", { token: other.token });
    expect((await call(h.app, "GET", "/me/agents", { token: other.token })).body).toEqual([]);
    expect((await call(h.app, "POST", "/me/agents/nobody-here/install", { token: other.token })).status).toBe(404);
  });
});

describe("developer agents", () => {
  it("registers an sdk agent, returns credentials once, and logs in with them", async () => {
    const res = await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("acme-travel") });
    expect(res.status).toBe(201);
    const { agent, credentials } = res.body as unknown as { agent: AgentRecord; credentials: Record<string, string> };
    expect(agent).toMatchObject({ id: "acme-travel", ownerId: dev.userId, firstParty: false, publisher: { verified: false } });
    expect(credentials).toMatchObject({ agentId: "acme-travel", mxid: "@agent-acme-travel:w4.test", homeserverUrl: "http://synapse.test" });
    expect(credentials.agentToken).toMatch(/^w4at_/);
    expect(credentials.webhookSecret).toBeUndefined();
    const stored = await h.sql`select token_hash from agent_credentials where agent_id = 'acme-travel'`;
    expect(stored[0]?.token_hash).not.toContain(credentials.agentToken!.slice(5));

    const login = await call(h.app, "POST", "/agent-auth/login", { body: { agentToken: credentials.agentToken } });
    expect(login.body).toMatchObject({ mxid: "@agent-acme-travel:w4.test", homeserverUrl: "http://synapse.test" });
    expect(decodeJwt(login.body.matrixLoginToken as string).sub).toBe("agent-acme-travel");
    expect((await h.matrix.login(login.body.matrixLoginToken as string)).userId).toBe("@agent-acme-travel:w4.test");
    expect((await call(h.app, "POST", "/agent-auth/login", { body: { agentToken: "w4at_" + "x".repeat(43) } })).status).toBe(401);
    expect((await call(h.app, "GET", "/me/agents", { token: dev.token })).body.map((a) => a.id)).toContain("acme-travel");
  });

  it("rejects reserved, first-party and duplicate ids, and invalid manifests", async () => {
    for (const id of ["scout", "web4", "admin", "web4-helper"]) {
      expect((await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent(id) })).status).toBe(409);
    }
    await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("taken") });
    expect((await call(h.app, "POST", "/developer/agents", { token: other.token, body: sdkAgent("taken") })).body.error?.code).toBe("agent_id_taken");
    expect((await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("Bad_Id") })).status).toBe(400);
    const hosted = sdkAgent("hosty", { runtime: { type: "hosted", systemPrompt: "Hi", capabilities: ["no-such-cap"] } });
    expect((await call(h.app, "POST", "/developer/agents", { token: dev.token, body: hosted })).body.error?.code).toBe("unknown_capability");
  });

  it("gives webhook agents a sealed secret the gateway can read back", async () => {
    const body = sdkAgent("hooky", { runtime: { type: "webhook", url: "https://hooks.example.com/w4" } });
    const res = await call(h.app, "POST", "/developer/agents", { token: dev.token, body });
    const secret = (res.body.credentials as { webhookSecret: string }).webhookSecret;
    expect(secret).toMatch(/^w4wh_/);
    const [row] = await h.sql<{ webhook_secret_enc: string }[]>`select webhook_secret_enc from agents where id = 'hooky'`;
    expect(row?.webhook_secret_enc).not.toContain(secret.slice(5));

    const internal = await call(h.app, "GET", "/internal/agents?runtime=webhook", { headers: gateway });
    expect(internal.body).toEqual([expect.objectContaining({ id: "hooky", webhookSecret: secret })]);
    // Webhook agents are run by the gateway: no self-login.
    const token = (res.body.credentials as { agentToken: string }).agentToken;
    expect((await call(h.app, "POST", "/agent-auth/login", { body: { agentToken: token } })).body.error?.code).toBe("runtime_not_allowed");
  });

  it("lets only the owner update, rotate and delete; deleted ids are never reused", async () => {
    const created = await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("mine") });
    const oldToken = (created.body.credentials as { agentToken: string }).agentToken;
    expect((await call(h.app, "PATCH", "/developer/agents/mine", { token: other.token, body: { name: "Hijack" } })).status).toBe(404);
    expect((await call(h.app, "PATCH", "/developer/agents/scout", { token: dev.token, body: { name: "Hijack" } })).status).toBe(404);
    const patched = await call(h.app, "PATCH", "/developer/agents/mine", {
      token: dev.token,
      body: { name: "Mine 2", id: "renamed", publisher: { name: "Me", verified: true } },
    });
    expect(patched.body).toMatchObject({ id: "mine", name: "Mine 2", publisher: { verified: false } });

    const rotated = await call(h.app, "POST", "/developer/agents/mine/rotate", { token: dev.token });
    expect(rotated.body.agentToken).not.toBe(oldToken);
    expect((await call(h.app, "POST", "/agent-auth/login", { body: { agentToken: oldToken } })).status).toBe(401);
    expect((await call(h.app, "POST", "/agent-auth/login", { body: { agentToken: rotated.body.agentToken } })).status).toBe(200);

    expect((await call(h.app, "DELETE", "/developer/agents/mine", { token: dev.token })).status).toBe(200);
    expect((await call(h.app, "GET", "/agents/mine")).status).toBe(404);
    expect((await call(h.app, "POST", "/agent-auth/login", { body: { agentToken: rotated.body.agentToken } })).status).toBe(401);
    expect((await call(h.app, "POST", "/developer/agents", { token: other.token, body: sdkAgent("mine") })).status).toBe(409);
  });

  it("hides private agents from the catalog and from other people's installs", async () => {
    await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("secret-agent", { visibility: "private" }) });
    expect((await call(h.app, "GET", "/agents")).body.map((a) => a.id)).not.toContain("secret-agent");
    expect((await call(h.app, "POST", "/me/agents/secret-agent/install", { token: other.token })).status).toBe(403);
  });

  it("redacts hosted prompts and capability headers for everyone but the owner", async () => {
    const cap = await call(h.app, "POST", "/developer/capabilities", {
      token: dev.token,
      body: { id: "acme-flights", name: "Flights", tagline: "Search flights", mcpUrl: "https://mcp.acme.test/mcp", headers: { "x-api-key": "k" }, publisher: { name: "Acme", verified: true } },
    });
    expect(cap.status).toBe(201);
    expect(cap.body).toMatchObject({ headers: { "x-api-key": "k" }, publisher: { verified: false } });
    expect((await call(h.app, "GET", "/capabilities/acme-flights")).body.headers).toEqual({});
    expect((await call(h.app, "GET", "/capabilities/acme-flights", { token: dev.token })).body.headers).toEqual({ "x-api-key": "k" });
    const internalCaps = await call(h.app, "GET", "/internal/capabilities", { headers: gateway });
    expect(internalCaps.body.find((c) => c.id === "acme-flights")?.headers).toEqual({ "x-api-key": "k" });

    const abilities = { shortlist: { instructions: "Secret recipe", history: 5 } };
    const hosted = sdkAgent("hosted-one", { runtime: { type: "hosted", systemPrompt: "Secret sauce", capabilities: ["acme-flights"], abilities } });
    await call(h.app, "POST", "/developer/agents", { token: dev.token, body: hosted });
    // The prompt and the per-ability instructions are the publisher's: the public listing has neither.
    expect((await call(h.app, "GET", "/agents/hosted-one")).body.runtime).toMatchObject({ systemPrompt: "", abilities: {} });
    expect((await call(h.app, "GET", "/agents/hosted-one", { token: dev.token })).body.runtime).toMatchObject({ systemPrompt: "Secret sauce", abilities });
    expect((await call(h.app, "POST", "/developer/capabilities", { token: dev.token, body: { ...cap.body, id: "web4-x" } })).status).toBe(409);
  });
});

describe("internal endpoints", () => {
  it("require the gateway secret", async () => {
    expect((await call(h.app, "GET", "/internal/agents")).status).toBe(401);
    expect((await call(h.app, "GET", "/internal/agents", { token: dev.token })).status).toBe(401);
    expect((await call(h.app, "POST", "/internal/agents/scout/login", { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
  });

  it("list hosted agents with full system prompts and log agents in", async () => {
    const prompt = "You plan trips for groups. ".repeat(20);
    await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("tripster", { runtime: { type: "hosted", systemPrompt: prompt } }) });
    const res = await call(h.app, "GET", "/internal/agents?runtime=hosted,webhook", { headers: gateway });
    expect(res.body.map((a) => a.id)).toEqual(["tripster"]);
    expect((res.body[0]?.runtime as { systemPrompt: string }).systemPrompt).toBe(prompt);
    expect((await call(h.app, "GET", "/agents/tripster")).body.runtime).toMatchObject({ systemPrompt: "" });
    expect((await call(h.app, "GET", "/internal/agents?runtime=bogus", { headers: gateway })).status).toBe(400);

    const login = await call(h.app, "POST", "/internal/agents/tripster/login", { headers: gateway });
    expect(login.body).toMatchObject({ homeserverUrl: "http://synapse.test", mxid: "@agent-tripster:w4.test" });
    expect((await h.matrix.login(login.body.matrixLoginToken as string)).userId).toBe("@agent-tripster:w4.test");
    expect((await call(h.app, "POST", "/internal/agents/missing/login", { headers: gateway })).status).toBe(404);
  });

  it("refuse to log in as sdk agents, which hold their own keys", async () => {
    await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("own-keys") });
    expect((await call(h.app, "POST", "/internal/agents/own-keys/login", { headers: gateway })).status).toBe(403);
  });
});

describe("agent principals", () => {
  it("may call read-only endpoints but not personal ones", async () => {
    const created = await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("helper") });
    const agentToken = (created.body.credentials as { agentToken: string }).agentToken;
    const login = await call(h.app, "POST", "/agent-auth/login", { body: { agentToken } });
    const { accessToken } = await h.matrix.login(login.body.matrixLoginToken as string);
    expect((await call(h.app, "GET", `/profiles/${encodeURIComponent(dev.userId)}`, { token: accessToken })).status).toBe(200);
    expect((await call(h.app, "GET", "/users/search?q=x", { token: accessToken })).status).toBe(200);
    const me = await call(h.app, "GET", "/me", { token: accessToken });
    expect(me.status).toBe(403);
    expect(me.body.error?.code).toBe("agents_not_allowed");
    expect((await call(h.app, "POST", "/friends/requests", { token: accessToken, body: { userId: dev.userId } })).status).toBe(403);
  });
});
