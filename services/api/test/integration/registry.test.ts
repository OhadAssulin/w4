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

describe("catalog", () => {
  it("lists the seven first-party agents in curated order, with valid records", async () => {
    const res = await call(h.app, "GET", "/agents");
    expect(res.body.map((a) => a.id)).toEqual(["scout", "glory", "quantum-analyst", "cartwise", "counsel", "relay", "tempo"]);
    for (const agent of res.body) {
      const record = AgentRecord.parse(agent);
      expect(record).toMatchObject({ firstParty: true, ownerId: null, publisher: { name: "Web4", verified: true } });
      expect(record.mxid).toBe(`@agent-${record.id}:w4.test`);
      expect(record.starterPrompts.length).toBeGreaterThanOrEqual(3);
      // System prompts are not public.
      expect(record.runtime).toMatchObject({ type: "hosted", systemPrompt: "" });
    }
    expect(res.body.find((a) => a.id === "quantum-analyst")?.pricing).toEqual({ type: "subscription", label: "$4/month" });
    expect(res.body.find((a) => a.id === "counsel")?.pricing).toEqual({ type: "subscription", label: "$8/month" });
  });

  it("filters by category and text", async () => {
    expect((await call(h.app, "GET", "/agents?category=work")).body.map((a) => a.id)).toEqual(["counsel", "relay"]);
    expect((await call(h.app, "GET", "/agents?q=contract")).body.map((a) => a.id)).toEqual(["counsel"]);
    expect((await call(h.app, "GET", "/agents?category=nope")).status).toBe(400);
  });

  it("serves agents by id and mxid, and capabilities without secrets", async () => {
    expect((await call(h.app, "GET", "/agents/scout")).body.name).toBe("Scout");
    expect((await call(h.app, "GET", `/agents/by-mxid/${encodeURIComponent("@agent-glory:w4.test")}`)).body.id).toBe("glory");
    expect((await call(h.app, "GET", `/agents/by-mxid/${encodeURIComponent("@agent-glory:elsewhere.org")}`)).status).toBe(404);
    const caps = await call(h.app, "GET", "/capabilities");
    expect(caps.body.map((c) => c.id).sort()).toEqual(["calendar-planner", "markets", "price-history", "web-research"]);
    for (const cap of caps.body) CapabilityManifest.parse(cap);
    expect((await call(h.app, "GET", "/capabilities/price-history")).body.suggestedFor).toEqual(["scout", "cartwise"]);
  });

  it("re-seeding is idempotent", async () => {
    await seedRegistry(h.sql);
    await seedRegistry(h.sql);
    expect((await call(h.app, "GET", "/agents")).body).toHaveLength(7);
  });
});

describe("installs", () => {
  it("new accounts start with Scout; install and uninstall others", async () => {
    expect((await call(h.app, "GET", "/me/agents", { token: dev.token })).body.map((a) => a.id)).toEqual(["scout"]);
    const installed = await call(h.app, "POST", "/me/agents/glory/install", { token: dev.token });
    expect(installed.body.installs).toBe(1);
    expect((await call(h.app, "GET", "/me/agents", { token: dev.token })).body.map((a) => a.id)).toEqual(["scout", "glory"]);
    await call(h.app, "DELETE", "/me/agents/glory/install", { token: dev.token });
    expect((await call(h.app, "GET", "/me/agents", { token: dev.token })).body.map((a) => a.id)).toEqual(["scout"]);
    expect((await call(h.app, "POST", "/me/agents/nobody-here/install", { token: dev.token })).status).toBe(404);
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

    const hosted = sdkAgent("hosted-one", { runtime: { type: "hosted", systemPrompt: "Secret sauce", capabilities: ["acme-flights"] } });
    await call(h.app, "POST", "/developer/agents", { token: dev.token, body: hosted });
    expect((await call(h.app, "GET", "/agents/hosted-one")).body.runtime).toMatchObject({ systemPrompt: "" });
    expect((await call(h.app, "GET", "/agents/hosted-one", { token: dev.token })).body.runtime).toMatchObject({ systemPrompt: "Secret sauce" });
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
    const res = await call(h.app, "GET", "/internal/agents?runtime=hosted,webhook", { headers: gateway });
    expect(res.body).toHaveLength(7);
    for (const agent of res.body) expect((agent.runtime as { systemPrompt: string }).systemPrompt.length).toBeGreaterThan(400);
    expect((await call(h.app, "GET", "/internal/agents?runtime=bogus", { headers: gateway })).status).toBe(400);

    const login = await call(h.app, "POST", "/internal/agents/scout/login", { headers: gateway });
    expect(login.body).toMatchObject({ homeserverUrl: "http://synapse.test", mxid: "@agent-scout:w4.test" });
    expect((await h.matrix.login(login.body.matrixLoginToken as string)).userId).toBe("@agent-scout:w4.test");
    expect((await call(h.app, "POST", "/internal/agents/missing/login", { headers: gateway })).status).toBe(404);
  });

  it("refuse to log in as sdk agents, which hold their own keys", async () => {
    await call(h.app, "POST", "/developer/agents", { token: dev.token, body: sdkAgent("own-keys") });
    expect((await call(h.app, "POST", "/internal/agents/own-keys/login", { headers: gateway })).status).toBe(403);
  });
});

describe("agent principals", () => {
  it("may call read-only endpoints but not personal ones", async () => {
    const login = await call(h.app, "POST", "/internal/agents/scout/login", { headers: gateway });
    const { accessToken } = await h.matrix.login(login.body.matrixLoginToken as string);
    expect((await call(h.app, "GET", `/profiles/${encodeURIComponent(dev.userId)}`, { token: accessToken })).status).toBe(200);
    expect((await call(h.app, "GET", "/users/search?q=x", { token: accessToken })).status).toBe(200);
    const me = await call(h.app, "GET", "/me", { token: accessToken });
    expect(me.status).toBe(403);
    expect(me.body.error?.code).toBe("agents_not_allowed");
    expect((await call(h.app, "POST", "/friends/requests", { token: accessToken, body: { userId: dev.userId } })).status).toBe(403);
  });
});
