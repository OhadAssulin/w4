// Who an invite is from, in effect (GET /me/invites/added-by): the client joins
// invites from your contacts, and from agents acting for them, on its own.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { call, createHarness, resetDatabase, signUp, type Harness, type TestUser } from "../helpers.js";

let h: Harness;
let dev: TestUser;
let ben: TestUser;
let noha: TestUser;
let sam: TestUser;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());
beforeEach(async () => {
  await resetDatabase(h.sql);
  dev = await signUp(h, "dev@example.com", { displayName: "Dev" });
  ben = await signUp(h, "ben@example.com", { displayName: "Ben" });
  noha = await signUp(h, "noha@example.com", { displayName: "Noha" });
  sam = await signUp(h, "sam@example.com", { displayName: "Sam" });
});

async function befriend(a: TestUser, b: TestUser): Promise<void> {
  const req = await call(h.app, "POST", "/friends/requests", { token: a.token, body: { userId: b.userId } });
  await call(h.app, "POST", `/friends/requests/${req.body.id as string}/accept`, { token: b.token });
}

/** Publishes "probe", Ben adds it and lets it contact his contacts; returns its Matrix token. */
async function probeFor(owner: TestUser): Promise<string> {
  const res = await call(h.app, "POST", "/developer/agents", {
    token: dev.token,
    body: { id: "probe", name: "Probe", tagline: "Tests", publisher: { name: "Dev" }, runtime: { type: "sdk" } },
  });
  await call(h.app, "POST", "/me/agents/probe/install", { token: owner.token });
  await call(h.app, "PUT", "/me/agents/probe/permissions", { token: owner.token, body: { people: { mode: "contacts" } } });
  const login = await call(h.app, "POST", "/agent-auth/login", { body: { agentToken: (res.body.credentials as { agentToken: string }).agentToken } });
  return (await h.matrix.login(login.body.matrixLoginToken as string)).accessToken;
}

const ask = (who: TestUser, inviter: string) => call(h.app, "GET", `/me/invites/added-by?inviter=${encodeURIComponent(inviter)}`, { token: who.token });

describe("added by", () => {
  it("names the person an agent acted for, from its grant, and whether they're your contact", async () => {
    await befriend(ben, noha);
    const agent = await probeFor(ben);
    // No grant yet: the agent hasn't been allowed to contact Noha for anyone.
    expect((await ask(noha, "@agent-probe:w4.test")).body).toEqual({ onBehalfOf: null, contact: false });
    const granted = await call(h.app, "POST", "/agent-api/outreach", { token: agent, body: { onBehalfOf: ben.userId, people: [noha.userId] } });
    expect(granted.body.allowed).toBe(true);
    expect((await ask(noha, "@agent-probe:w4.test")).body).toEqual({ onBehalfOf: ben.userId, contact: true });
    // Sam isn't Ben's contact, so Probe got no grant for him.
    expect((await ask(sam, "@agent-probe:w4.test")).body).toEqual({ onBehalfOf: null, contact: false });
  });

  it("tells people inviting you apart: contacts and everyone else", async () => {
    await befriend(ben, noha);
    expect((await ask(noha, ben.userId)).body).toEqual({ onBehalfOf: ben.userId, contact: true });
    expect((await ask(noha, sam.userId)).body).toEqual({ onBehalfOf: sam.userId, contact: false });
    expect((await ask(noha, "@nobody:w4.test")).body).toEqual({ onBehalfOf: "@nobody:w4.test", contact: false });
  });

  it("needs a signed-in person and a user id", async () => {
    expect((await call(h.app, "GET", `/me/invites/added-by?inviter=${encodeURIComponent(ben.userId)}`)).status).toBe(401);
    expect((await ask(noha, "not-an-id")).status).toBe(400);
  });
});
