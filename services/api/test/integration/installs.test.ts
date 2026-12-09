// My agents: paying for agents, their settings, their permissions, and the
// agent's side of it (/agent-api/*, the homeserver's invite policy).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AgentInstallation, MyInstall, OutreachDecision } from "@w4/events";
import { call, createHarness, resetDatabase, SECRETS, signUp, type Harness, type TestUser } from "../helpers.js";

let h: Harness;
let dev: TestUser;
let alex: TestUser;
let maya: TestUser;
const gateway = { authorization: `Bearer ${SECRETS.GATEWAY_SHARED_SECRET}` };

beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());
beforeEach(async () => {
  await resetDatabase(h.sql);
  dev = await signUp(h, "dev@example.com", { displayName: "Dev" });
  alex = await signUp(h, "alex@example.com", { displayName: "Alex" });
  maya = await signUp(h, "maya@example.com", { displayName: "Maya" });
});

const CONFIG = [
  { key: "city", label: "Home city", required: true },
  { key: "style", label: "Style", type: "select", options: ["frugal", "balanced", "premium"], default: "balanced" },
  { key: "api_key", label: "Flights API key", type: "secret" },
];

async function publish(id: string, extra: Record<string, unknown> = {}): Promise<string> {
  const res = await call(h.app, "POST", "/developer/agents", {
    token: dev.token,
    body: { id, name: id[0]!.toUpperCase() + id.slice(1), tagline: "Helps", publisher: { name: "Dev" }, runtime: { type: "sdk" }, ...extra },
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body.credentials as { agentToken: string }).agentToken;
}

/** The agent's own Matrix access token, the way the SDK gets one. */
async function agentSession(agentToken: string): Promise<string> {
  const login = await call(h.app, "POST", "/agent-auth/login", { body: { agentToken } });
  return (await h.matrix.login(login.body.matrixLoginToken as string)).accessToken;
}

const SUB = { type: "subscription", amount: 800, currency: "USD", period: "month", trialDays: 7 };

describe("paid agents", () => {
  it("need the exact price accepted, start a trial, and stop on removal", async () => {
    await publish("dana", { pricing: SUB });
    const agent = await call(h.app, "GET", "/agents/dana");
    expect(agent.body.pricing).toMatchObject({ label: "$8/month", trialDays: 7 });

    const unpaid = await call(h.app, "POST", "/me/agents/dana/install", { token: alex.token });
    expect(unpaid.status).toBe(402);
    expect(unpaid.body.error?.code).toBe("payment_required");
    const stale = await call(h.app, "POST", "/me/agents/dana/install", { token: alex.token, body: { accept: { amount: 500, currency: "USD", period: "month" } } });
    expect(stale.status).toBe(402);

    const paid = await call(h.app, "POST", "/me/agents/dana/install", { token: alex.token, body: { accept: { amount: 800, currency: "USD", period: "month" } } });
    expect(paid.status).toBe(200);
    const install = MyInstall.parse(paid.body.install);
    expect(install.status).toBe("trial");
    expect(install.plan).toMatchObject({ type: "subscription", amount: 800, label: "$8/month", provider: "simulated" });
    const days = (Date.parse(install.plan!.trialEndsAt!) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(7);

    // Adding again doesn't charge again.
    const again = await call(h.app, "POST", "/me/agents/dana/install", { token: alex.token });
    expect((again.body.install as MyInstall).plan?.reference).toBe(install.plan?.reference);

    await call(h.app, "DELETE", "/me/agents/dana/install", { token: alex.token });
    expect((await call(h.app, "GET", "/me/installs", { token: alex.token })).body).toEqual([]);
  });

  it("are free for their own developer", async () => {
    await publish("dana", { pricing: SUB });
    const res = await call(h.app, "GET", "/me/installs", { token: dev.token });
    expect(res.body).toEqual([expect.objectContaining({ agentId: "dana", status: "active", plan: null })]);
  });

  it("rejects prices without an amount", async () => {
    const res = await call(h.app, "POST", "/developer/agents", {
      token: dev.token,
      body: { id: "cheap", name: "Cheap", tagline: "x", publisher: { name: "Dev" }, runtime: { type: "sdk" }, pricing: { type: "one_time" } },
    });
    expect(res.body.error?.code).toBe("invalid_pricing");
  });
});

describe("listing extras", () => {
  it("keeps screenshots and settings, and checks them", async () => {
    const shots = [
      { url: "mxc://w4.test/abc", caption: "A shortlist", kind: "app" },
      { url: "https://cdn.example.com/chat.png", caption: "Planning with friends" },
    ];
    await publish("noa", { screenshots: shots, config: CONFIG, pictures: [{ url: "mxc://w4.test/face1", label: "Portrait" }, { url: "mxc://w4.test/face2" }] });
    const noa = await call(h.app, "GET", "/agents/noa");
    expect(noa.body.pictures).toEqual([{ url: "mxc://w4.test/face1", label: "Portrait" }, { url: "mxc://w4.test/face2", label: "" }]);
    expect(noa.body.screenshots).toEqual([shots[0], { ...shots[1], kind: "conversation" }]);
    expect((noa.body.config as unknown[]).length).toBe(3);

    const bad = (body: Record<string, unknown>) =>
      call(h.app, "POST", "/developer/agents", { token: dev.token, body: { id: "bad", name: "Bad", tagline: "x", publisher: { name: "D" }, runtime: { type: "sdk" }, ...body } });
    expect((await bad({ screenshots: [{ url: "javascript:alert(1)" }] })).body.error?.code).toBe("invalid_screenshot");
    expect((await bad({ pictures: [{ url: "data:image/png;base64,AAAA" }] })).body.error?.code).toBe("invalid_picture");
    expect((await bad({ config: [{ key: "a", label: "A" }, { key: "a", label: "B" }] })).body.error?.code).toBe("invalid_config");
    expect((await bad({ config: [{ key: "Bad Key", label: "A" }] })).status).toBe(400);
  });
});

describe("settings", () => {
  it("start from defaults, are validated, and keep secrets out of the person's view", async () => {
    const token = await publish("noa", { config: CONFIG });
    await call(h.app, "POST", "/me/agents/noa/install", { token: alex.token });
    expect((await call(h.app, "GET", "/me/installs", { token: alex.token })).body[0]?.settings).toEqual({ style: "balanced" });

    const missing = await call(h.app, "PUT", "/me/agents/noa/settings", { token: alex.token, body: { settings: { style: "premium" } } });
    expect(missing.body.error).toMatchObject({ code: "invalid_settings", message: "Home city is required." });
    const wrong = await call(h.app, "PUT", "/me/agents/noa/settings", { token: alex.token, body: { settings: { city: "Lisbon", style: "lavish" } } });
    expect(wrong.status).toBe(400);

    const saved = await call(h.app, "PUT", "/me/agents/noa/settings", {
      token: alex.token,
      body: { settings: { city: "Lisbon", style: "premium", api_key: "sk-123", junk: "x" } },
    });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ settings: { city: "Lisbon", style: "premium" }, secretsSet: ["api_key"] });
    expect(JSON.stringify(saved.body)).not.toContain("sk-123");
    const [row] = await h.sql<{ secrets: Record<string, string> }[]>`select i.secrets from agent_installs i join accounts a on a.id = i.account_id where i.agent_id = 'noa' and a.user_id = ${alex.userId}`;
    expect(row?.secrets.api_key).toMatch(/^v1\./);

    // Leaving the secret out keeps it; the agent reads everything.
    await call(h.app, "PUT", "/me/agents/noa/settings", { token: alex.token, body: { settings: { city: "Porto" } } });
    const session = await agentSession(token);
    const mine = await call(h.app, "GET", `/agent-api/installs/${encodeURIComponent(alex.userId)}`, { token: session });
    expect(AgentInstallation.parse(mine.body)).toMatchObject({ displayName: "Alex", status: "active", settings: { city: "Porto", style: "premium", api_key: "sk-123" } });
    const all = await call(h.app, "GET", "/agent-api/installs", { token: session });
    expect(all.body.map((i) => i.userId)).toEqual([dev.userId, alex.userId]);
    expect((await call(h.app, "GET", `/agent-api/installs/${encodeURIComponent(maya.userId)}`, { token: session })).status).toBe(404);
  });

  it("are only for agents, and only for people who added them", async () => {
    await publish("noa", { config: CONFIG });
    expect((await call(h.app, "GET", "/agent-api/installs", { token: alex.token })).body.error?.code).toBe("agents_only");
    expect((await call(h.app, "PUT", "/me/agents/noa/settings", { token: maya.token, body: { settings: {} } })).status).toBe(404);
  });
});

describe("abilities", () => {
  const SHORTLIST = { name: "shortlist", description: "Shortlist 3–5 options with a pick", hint: "what, budget, where" };

  it("are published by the agent itself and show in its listing", async () => {
    const token = await publish("noa", { starterPrompts: ["Compare three laptops"] });
    const session = await agentSession(token);
    expect((await call(h.app, "GET", "/agent-api/abilities", { token: session })).body.abilities).toEqual([]);

    const put = await call(h.app, "PUT", "/agent-api/abilities", { token: session, body: { abilities: [SHORTLIST, { name: "deal", description: "Is this a good price?" }] } });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect((put.body.abilities as { name: string }[]).map((a) => a.name)).toEqual(["shortlist", "deal"]);
    expect(typeof put.body.updatedAt).toBe("string");

    // The store sees them; nothing else in the listing changed.
    const listed = await call(h.app, "GET", "/agents/noa");
    expect(listed.body.abilities).toEqual([SHORTLIST, { name: "deal", description: "Is this a good price?" }]);
    expect(listed.body.starterPrompts).toEqual(["Compare three laptops"]);

    // Publishing again replaces the list.
    await call(h.app, "PUT", "/agent-api/abilities", { token: session, body: { abilities: [SHORTLIST] } });
    expect((await call(h.app, "GET", "/agent-api/abilities", { token: session })).body.abilities).toEqual([SHORTLIST]);
    // A later edit of the listing by its developer keeps them.
    await call(h.app, "PATCH", "/developer/agents/noa", { token: dev.token, body: { tagline: "Still helps" } });
    expect((await call(h.app, "GET", "/agents/noa")).body.abilities).toEqual([SHORTLIST]);
  });

  it("are checked, and only agents publish them", async () => {
    const session = await agentSession(await publish("noa"));
    const bad = (abilities: unknown) => call(h.app, "PUT", "/agent-api/abilities", { token: session, body: { abilities } });
    expect((await bad([{ name: "Not OK", description: "x" }])).status).toBe(400);
    expect((await bad([SHORTLIST, SHORTLIST])).status).toBe(400);
    expect((await bad(Array.from({ length: 13 }, (_, i) => ({ name: `a${i}`, description: "x" })))).status).toBe(400);
    expect((await call(h.app, "PUT", "/agent-api/abilities", { token: alex.token, body: { abilities: [SHORTLIST] } })).body.error?.code).toBe("agents_only");
  });
});

describe("choosing abilities", () => {
  const DEEP = { name: "deep", description: "Deep research", pricing: { type: "usage", amount: 50, unit: "use" } };
  const PLUS = { name: "plus", description: "Weekly digest", pricing: { type: "subscription", amount: 200, period: "month" } };
  const toggle = (token: string, name: string, body: Record<string, unknown>) => call(h.app, "PUT", `/me/agents/noa/abilities/${name}`, { token, body });

  async function setup() {
    const session = await agentSession(await publish("noa"));
    await call(h.app, "PUT", "/agent-api/abilities", { token: session, body: { abilities: [{ name: "shortlist", description: "Shortlist" }, DEEP, PLUS] } });
    return session;
  }

  it("lets people switch free ones off and on", async () => {
    await setup();
    expect((await toggle(alex.token, "shortlist", { enabled: false })).status).toBe(404); // not added yet
    await call(h.app, "POST", "/me/agents/noa/install", { token: alex.token });
    const off = await toggle(alex.token, "shortlist", { enabled: false });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect(MyInstall.parse(off.body).abilities.shortlist).toMatchObject({ enabled: false, plan: null });
    expect(MyInstall.parse((await toggle(alex.token, "shortlist", { enabled: true })).body).abilities.shortlist?.enabled).toBe(true);
    expect((await toggle(alex.token, "nope", { enabled: true })).status).toBe(404);
  });

  it("turn a paid one on only at its exact price, and count its uses", async () => {
    const session = await setup();
    await call(h.app, "POST", "/me/agents/noa/install", { token: alex.token });
    const unpaid = await toggle(alex.token, "deep", { enabled: true });
    expect(unpaid.status).toBe(402);
    expect(unpaid.body.error?.message).toContain("$0.50 per use");
    expect((await toggle(alex.token, "deep", { enabled: true, accept: { amount: 40, currency: "USD" } })).status).toBe(402);
    const on = await toggle(alex.token, "deep", { enabled: true, accept: { amount: 50, currency: "USD" } });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(MyInstall.parse(on.body).abilities.deep).toMatchObject({ enabled: true, uses: 0, plan: { type: "usage", amount: 50, label: "$0.50 per use", provider: "simulated" } });

    // The agent sees the choice, and counts each use.
    const seen = await call(h.app, "GET", `/agent-api/installs/${encodeURIComponent(alex.userId)}`, { token: session });
    expect(AgentInstallation.parse(seen.body).abilities.deep?.plan?.type).toBe("usage");
    const use = () => call(h.app, "POST", "/agent-api/abilities/deep/uses", { token: session, body: { userId: alex.userId } });
    expect((await use()).body).toEqual({ uses: 1 });
    expect((await use()).body).toEqual({ uses: 2 });
    expect((await call(h.app, "POST", "/agent-api/abilities/deep/uses", { token: session, body: { userId: maya.userId } })).status).toBe(403);
    expect((await call(h.app, "POST", "/agent-api/abilities/deep/uses", { token: alex.token, body: { userId: alex.userId } })).status).toBe(403);

    // Switching it off keeps the accepted price; on again needs no second acceptance.
    await toggle(alex.token, "deep", { enabled: false });
    expect((await toggle(alex.token, "deep", { enabled: true })).status).toBe(200);
  });

  it("stop a subscription when it's switched off, and are free for their own developer", async () => {
    await setup();
    await call(h.app, "POST", "/me/agents/noa/install", { token: alex.token });
    await toggle(alex.token, "plus", { enabled: true, accept: { amount: 200, currency: "USD", period: "month" } });
    expect(MyInstall.parse((await toggle(alex.token, "plus", { enabled: false })).body).abilities.plus).toMatchObject({ enabled: false, plan: null });
    expect((await toggle(alex.token, "plus", { enabled: true })).status).toBe(402);

    await call(h.app, "POST", "/me/agents/noa/install", { token: dev.token });
    const own = await toggle(dev.token, "deep", { enabled: true });
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    expect(MyInstall.parse(own.body).abilities.deep).toMatchObject({ enabled: true, plan: { provider: "owner", amount: 0 } });
  });
});

describe("your name for your agent", () => {
  it("is given when adding it, changed later, and read by the agent", async () => {
    const token = await publish("artist", { suggestedNames: ["Haring", "Leo"] });
    const added = await call(h.app, "POST", "/me/agents/artist/install", { token: alex.token, body: { persona: { name: "  Leo ", gender: "male" } } });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    expect(MyInstall.parse(added.body.install).persona).toEqual({ name: "Leo", gender: "male" });
    expect((added.body.agent as { suggestedNames: string[] }).suggestedNames).toEqual(["Haring", "Leo"]);

    const renamed = await call(h.app, "PUT", "/me/agents/artist/persona", { token: alex.token, body: { name: "Haring", avatarUrl: "mxc://w4.local/abc" } });
    expect(renamed.body.persona).toEqual({ name: "Haring", avatarUrl: "mxc://w4.local/abc" });
    // Not a picture URL, a name too long: refused.
    expect((await call(h.app, "PUT", "/me/agents/artist/persona", { token: alex.token, body: { avatarUrl: "javascript:alert(1)" } })).status).toBe(400);
    expect((await call(h.app, "PUT", "/me/agents/artist/persona", { token: alex.token, body: { name: "x".repeat(41) } })).status).toBe(400);
    // Only for an agent you added.
    expect((await call(h.app, "PUT", "/me/agents/artist/persona", { token: maya.token, body: { name: "Mine" } })).status).toBe(404);

    const session = await agentSession(token);
    const seen = await call(h.app, "GET", `/agent-api/installs/${encodeURIComponent(alex.userId)}`, { token: session });
    expect(AgentInstallation.parse(seen.body).persona).toEqual({ name: "Haring", avatarUrl: "mxc://w4.local/abc" });
  });
});

describe("permissions and outreach", () => {
  async function setup() {
    const token = await publish("yael");
    await publish("noa");
    await call(h.app, "POST", "/me/agents/yael/install", { token: alex.token });
    return agentSession(token);
  }
  const ask = (session: string, body: Record<string, unknown>) =>
    call(h.app, "POST", "/agent-api/outreach", { token: session, body: { onBehalfOf: alex.userId, ...body } });
  const policy = (inviter: string, invitee: string) =>
    call(h.app, "POST", "/internal/policy/invite", { headers: gateway, body: { inviter, invitee, roomId: "!r:w4.test" } });

  it("start closed: the agent may only talk where it's been added", async () => {
    const session = await setup();
    expect((await call(h.app, "GET", "/me/installs", { token: alex.token })).body[0]?.permissions).toEqual({
      people: { mode: "none", allow: [] },
      groups: { mode: "none", allow: [] },
      agents: { mode: "none", allow: [] },
    });
    const res = OutreachDecision.parse((await ask(session, { people: [maya.userId], agents: ["noa"] })).body);
    expect(res).toMatchObject({ allowed: false, grantId: null });
    expect(res.targets.map((t) => t.reason)).toEqual(["Alex hasn't let Yael contact people for them.", "Alex hasn't let Yael talk to other agents."]);
    expect((await policy("@agent-yael:w4.test", maya.userId)).body).toMatchObject({ allow: false });
    // Its own person is always reachable.
    expect((await policy("@agent-yael:w4.test", alex.userId)).body).toEqual({ allow: true });
  });

  it("follow the person's choices, and grants let invites through for a while", async () => {
    const session = await setup();
    const saved = await call(h.app, "PUT", "/me/agents/yael/permissions", {
      token: alex.token,
      body: { people: { mode: "selected", allow: [maya.userId] }, agents: { mode: "selected", allow: ["noa"] }, groups: { mode: "selected", allow: ["!book:w4.test"] } },
    });
    expect(saved.status).toBe(200);
    const res = OutreachDecision.parse((await ask(session, { people: [maya.userId, dev.userId], agents: ["@agent-noa:w4.test"], groups: ["!book:w4.test", "!other:w4.test"] })).body);
    expect(res.targets.map((t) => [t.kind, t.allowed])).toEqual([
      ["person", true],
      ["person", false],
      ["agent", true],
      ["group", true],
      ["group", false],
    ]);
    expect(res.allowed).toBe(false);
    expect(res.grantId).toMatch(/^og_/);
    expect((await policy("@agent-yael:w4.test", maya.userId)).body).toEqual({ allow: true });
    expect((await policy("@agent-yael:w4.test", "@agent-noa:w4.test")).body).toEqual({ allow: true });
    expect((await policy("@agent-yael:w4.test", dev.userId)).body).toEqual({ allow: true }); // its developer
    expect((await policy("@agent-yael:w4.test", "@stranger:w4.test")).body.allow).toBe(false);

    // Narrowing the permissions withdraws live grants at once.
    await call(h.app, "PUT", "/me/agents/yael/permissions", { token: alex.token, body: {} });
    expect((await policy("@agent-yael:w4.test", maya.userId)).body.allow).toBe(false);
  });

  it("lets 'contacts' mean the person's friends", async () => {
    const session = await setup();
    await call(h.app, "PUT", "/me/agents/yael/permissions", { token: alex.token, body: { people: { mode: "contacts" } } });
    expect(OutreachDecision.parse((await ask(session, { people: [maya.userId] })).body).allowed).toBe(false);
    const req = await call(h.app, "POST", "/friends/requests", { token: alex.token, body: { userId: maya.userId } });
    await call(h.app, "POST", `/friends/requests/${req.body.id as string}/accept`, { token: maya.token });
    expect(OutreachDecision.parse((await ask(session, { people: [maya.userId] })).body).allowed).toBe(true);
  });

  it("refuses outreach for people who haven't added the agent, and bad permission lists", async () => {
    const session = await setup();
    expect((await call(h.app, "POST", "/agent-api/outreach", { token: session, body: { onBehalfOf: maya.userId, people: [alex.userId] } })).body.error?.code).toBe("not_installed");
    expect((await call(h.app, "PUT", "/me/agents/yael/permissions", { token: alex.token, body: { people: { mode: "selected", allow: ["maya"] } } })).status).toBe(400);
  });
});

describe("invite policy for people", () => {
  const policy = (inviter: string, invitee: string) =>
    call(h.app, "POST", "/internal/policy/invite", { headers: gateway, body: { inviter, invitee, roomId: "!r:w4.test" } });

  it("lets people invite free agents, paid ones only once added, private ones never", async () => {
    await publish("noa");
    await publish("dana", { pricing: SUB });
    await publish("secret", { visibility: "private" });
    expect((await policy(alex.userId, "@agent-noa:w4.test")).body).toEqual({ allow: true });
    const paid = await policy(alex.userId, "@agent-dana:w4.test");
    expect(paid.body).toEqual({ allow: false, reason: "Dana costs $8/month. Add it from the Agent Store first." });
    await call(h.app, "POST", "/me/agents/dana/install", { token: alex.token, body: { accept: { amount: 800, currency: "USD", period: "month" } } });
    expect((await policy(alex.userId, "@agent-dana:w4.test")).body).toEqual({ allow: true });
    expect((await policy(alex.userId, "@agent-secret:w4.test")).body.allow).toBe(false);
    expect((await policy(dev.userId, "@agent-secret:w4.test")).body.allow).toBe(true);
    expect((await policy(alex.userId, maya.userId)).body).toEqual({ allow: true });
    expect((await call(h.app, "POST", "/internal/policy/invite", { body: { inviter: alex.userId, invitee: maya.userId, roomId: "!r:w4.test" } })).status).toBe(401);
  });
});
