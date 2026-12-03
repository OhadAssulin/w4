import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { SocialEvent } from "@w4/events";
import { contactHash } from "../../src/social/contact-hash.js";
import { call, createHarness, resetDatabase, signUp, type Harness, type TestUser } from "../helpers.js";

let h: Harness;
let maya: TestUser;
let ben: TestUser;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());
beforeEach(async () => {
  await resetDatabase(h.sql);
  maya = await signUp(h, "maya@example.com", { displayName: "Maya Cohen", handle: "maya" });
  ben = await signUp(h, "ben@example.com", { displayName: "Ben Levi", handle: "ben" });
});

/** Subscribes to the in-process bus for a user (the SSE route is tested separately). */
async function listen(user: TestUser) {
  const [row] = await h.sql<{ id: string }[]>`select id from accounts where user_id = ${user.userId}`;
  const got: SocialEvent[] = [];
  const stop = h.ctx.bus.subscribe(row!.id, (e) => got.push(e));
  return { got, stop };
}

describe("friend requests", () => {
  it("request -> accept makes both friends and notifies both", async () => {
    const mayaEvents = await listen(maya);
    const benEvents = await listen(ben);
    const sent = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId, message: "Hi!" } });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ status: "pending", message: "Hi!", from: { userId: maya.userId }, to: { userId: ben.userId } });
    expect(benEvents.got.map((e) => e.type)).toEqual(["friend_request"]);

    const lists = await call(h.app, "GET", "/friends/requests", { token: ben.token });
    expect(lists.body.incoming).toHaveLength(1);
    expect(lists.body.outgoing).toHaveLength(0);

    const accepted = await call(h.app, "POST", `/friends/requests/${sent.body.id}/accept`, { token: ben.token });
    expect(accepted.body.status).toBe("accepted");
    const mayaFriends = await call(h.app, "GET", "/friends", { token: maya.token });
    const benFriends = await call(h.app, "GET", "/friends", { token: ben.token });
    expect(mayaFriends.body.map((f) => (f.profile as { userId: string }).userId)).toEqual([ben.userId]);
    expect(benFriends.body.map((f) => (f.profile as { userId: string }).userId)).toEqual([maya.userId]);
    expect(mayaEvents.got.find((e) => e.type === "friend_accepted")).toMatchObject({ friend: { profile: { userId: ben.userId } } });
    expect(benEvents.got.find((e) => e.type === "friend_accepted")).toMatchObject({ friend: { profile: { userId: maya.userId } } });
    mayaEvents.stop();
    benEvents.stop();
  });

  it("auto-accepts when both people ask", async () => {
    await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    const reverse = await call(h.app, "POST", "/friends/requests", { token: ben.token, body: { userId: maya.userId } });
    expect(reverse.body.status).toBe("accepted");
    expect((await call(h.app, "GET", "/friends", { token: maya.token })).body).toHaveLength(1);
    expect((await call(h.app, "GET", "/friends/requests", { token: maya.token })).body).toEqual({ incoming: [], outgoing: [] });
  });

  it("is idempotent, and refuses self, agents and existing friends", async () => {
    const a = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    const b = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    expect(b.status).toBe(200);
    expect(b.body.id).toBe(a.body.id);
    expect((await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: maya.userId } })).body.error?.code).toBe("is_self");
    expect((await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: "@agent-scout:w4.test" } })).body.error?.code).toBe(
      "not_a_person",
    );
    await call(h.app, "POST", `/friends/requests/${a.body.id}/accept`, { token: ben.token });
    expect((await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } })).status).toBe(409);
  });

  it("decline and cancel are limited to the right person", async () => {
    const req = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    expect((await call(h.app, "POST", `/friends/requests/${req.body.id}/decline`, { token: maya.token })).status).toBe(404);
    expect((await call(h.app, "POST", `/friends/requests/${req.body.id}/accept`, { token: maya.token })).status).toBe(404);
    expect((await call(h.app, "POST", `/friends/requests/${req.body.id}/decline`, { token: ben.token })).body.status).toBe("declined");
    expect((await call(h.app, "POST", `/friends/requests/${req.body.id}/accept`, { token: ben.token })).status).toBe(409);

    const again = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    expect((await call(h.app, "POST", `/friends/requests/${again.body.id}/cancel`, { token: maya.token })).body.status).toBe("cancelled");
  });

  it("records the DM room and unfriends", async () => {
    const req = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    await call(h.app, "POST", `/friends/requests/${req.body.id}/accept`, { token: ben.token });
    const dm = await call(h.app, "PUT", `/friends/${encodeURIComponent(ben.userId)}/dm`, { token: maya.token, body: { roomId: "!dm:w4.test" } });
    expect(dm.body.dmRoomId).toBe("!dm:w4.test");
    expect((await call(h.app, "GET", "/friends", { token: ben.token })).body[0]?.dmRoomId).toBe("!dm:w4.test");
    expect((await call(h.app, "PUT", `/friends/${encodeURIComponent(ben.userId)}/dm`, { token: maya.token, body: { roomId: "nope" } })).status).toBe(400);

    expect((await call(h.app, "DELETE", `/friends/${encodeURIComponent(ben.userId)}`, { token: maya.token })).status).toBe(200);
    expect((await call(h.app, "GET", "/friends", { token: ben.token })).body).toEqual([]);
  });
});

describe("blocks", () => {
  it("end the friendship, cancel requests and hide people from search", async () => {
    const req = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    await call(h.app, "POST", `/friends/requests/${req.body.id}/accept`, { token: ben.token });
    expect((await call(h.app, "GET", "/users/search?q=ben", { token: maya.token })).body).toHaveLength(1);

    expect((await call(h.app, "POST", "/blocks", { token: maya.token, body: { userId: ben.userId } })).status).toBe(200);
    expect((await call(h.app, "GET", "/friends", { token: ben.token })).body).toEqual([]);
    expect((await call(h.app, "GET", "/blocks", { token: maya.token })).body.map((p) => p.userId)).toEqual([ben.userId]);
    expect((await call(h.app, "POST", "/friends/requests", { token: ben.token, body: { userId: maya.userId } })).status).toBe(403);
    expect((await call(h.app, "GET", "/users/search?q=ben", { token: maya.token })).body).toEqual([]);
    expect((await call(h.app, "GET", "/users/search?q=maya", { token: ben.token })).body).toEqual([]);

    await call(h.app, "DELETE", `/blocks/${encodeURIComponent(ben.userId)}`, { token: maya.token });
    expect((await call(h.app, "GET", "/users/search?q=ben", { token: maya.token })).body).toHaveLength(1);
  });
});

describe("profiles and search", () => {
  it("searches handles and display-name words, excluding myself", async () => {
    await signUp(h, "noa@example.com", { displayName: "Noa Ben-David", handle: "noa.bd" });
    const byHandle = await call(h.app, "GET", "/users/search?q=@ben", { token: maya.token });
    expect(byHandle.body[0]?.handle).toBe("ben");
    const byWord = await call(h.app, "GET", "/users/search?q=coh", { token: ben.token });
    expect(byWord.body.map((p) => p.handle)).toEqual(["maya"]);
    expect((await call(h.app, "GET", "/users/search?q=maya", { token: maya.token })).body).toEqual([]);
    expect((await call(h.app, "GET", "/users/search?q=%25", { token: maya.token })).body).toEqual([]);
  });

  it("enforces unique, unreserved handles and mirrors the display name", async () => {
    expect((await call(h.app, "PATCH", "/me", { token: ben.token, body: { handle: "MAYA" } })).body.error?.code).toBe("handle_taken");
    expect((await call(h.app, "PATCH", "/me", { token: ben.token, body: { handle: "support" } })).body.error?.code).toBe("handle_reserved");
    expect((await call(h.app, "PATCH", "/me", { token: ben.token, body: { avatarUrl: "javascript:alert(1)" } })).status).toBe(400);
    const mayaEvents = await listen(maya);
    const req = await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });
    await call(h.app, "POST", `/friends/requests/${req.body.id}/accept`, { token: ben.token });
    const res = await call(h.app, "PATCH", "/me", { token: ben.token, body: { displayName: "Ben L.", bio: "Hiking" } });
    expect(res.body).toMatchObject({ displayName: "Ben L.", bio: "Hiking", handle: "ben" });
    expect(h.matrix.displayNames.get(ben.userId)).toBe("Ben L.");
    expect(mayaEvents.got.some((e) => e.type === "profile_updated" && e.profile.displayName === "Ben L.")).toBe(true);
    mayaEvents.stop();
  });

  it("checks a handle with the same rules PATCH /me enforces", async () => {
    const check = async (handle: string) => (await call(h.app, "GET", `/handles/check?handle=${handle}`, { token: ben.token })).body;
    expect(await check("ben")).toEqual({ status: "yours" });
    expect(await check("maya")).toEqual({ status: "taken" });
    expect(await check("ben.levi")).toEqual({ status: "available" });
    expect(await check("web4.member")).toMatchObject({ status: "reserved", reason: "That handle is reserved." });
    expect(await check("support")).toMatchObject({ status: "reserved" });
    expect((await call(h.app, "GET", "/handles/check?handle=A!", { token: ben.token })).status).toBe(400);
    expect((await call(h.app, "GET", "/handles/check?handle=ben.levi")).status).toBe(401);
  });

  it("serves people and agents from /profiles", async () => {
    const person = await call(h.app, "GET", `/profiles/${encodeURIComponent(ben.userId)}`, { token: maya.token });
    expect(person.body).toMatchObject({ displayName: "Ben Levi", isAgent: false });
    expect(person.body).not.toHaveProperty("email");
    await call(h.app, "POST", "/developer/agents", {
      token: ben.token,
      body: { id: "noa", name: "Noa", tagline: "Compares options", publisher: { name: "Ben" }, runtime: { type: "sdk" } },
    });
    const agent = await call(h.app, "GET", `/profiles/${encodeURIComponent("@agent-noa:w4.test")}`, { token: maya.token });
    expect(agent.body).toMatchObject({ displayName: "Noa", isAgent: true });
  });
});

describe("invites", () => {
  it("create -> public preview -> redeem befriends and notifies the inviter", async () => {
    const mayaEvents = await listen(maya);
    const invite = await call(h.app, "POST", "/invites", { token: maya.token, body: { roomId: "!crew:w4.test", roomName: "Weekend crew" } });
    expect(invite.status).toBe(201);
    expect(invite.body.url).toBe(`w4://invite/${invite.body.token}`);
    const days = (Date.parse(invite.body.expiresAt as string) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);

    const preview = await call(h.app, "GET", `/invites/${invite.body.token}`);
    expect(preview.body).toMatchObject({ roomName: "Weekend crew", inviter: { userId: maya.userId } });
    expect(JSON.stringify(preview.body)).not.toContain("!crew");

    expect((await call(h.app, "POST", `/invites/${invite.body.token}/redeem`, { token: maya.token })).body.error?.code).toBe("own_invite");
    const redeemed = await call(h.app, "POST", `/invites/${invite.body.token}/redeem`, { token: ben.token });
    expect(redeemed.body).toMatchObject({ friend: { profile: { userId: maya.userId } } });
    expect(mayaEvents.got.find((e) => e.type === "invite_redeemed")).toMatchObject({ roomId: "!crew:w4.test", profile: { userId: ben.userId } });

    // Redeeming twice is harmless and doesn't re-notify.
    await call(h.app, "POST", `/invites/${invite.body.token}/redeem`, { token: ben.token });
    expect(mayaEvents.got.filter((e) => e.type === "invite_redeemed")).toHaveLength(1);
    mayaEvents.stop();
  });

  it("expire and are stored hashed", async () => {
    const invite = await call(h.app, "POST", "/invites", { token: maya.token, body: {} });
    const rows = await h.sql`select token_hash from invites`;
    expect(rows[0]?.token_hash).not.toBe(invite.body.token);
    await h.sql`update invites set expires_at = now() - interval '1 second'`;
    expect((await call(h.app, "GET", `/invites/${invite.body.token}`)).status).toBe(404);
    expect((await call(h.app, "GET", "/invites/short")).status).toBe(400);
  });
});

describe("contact discovery", () => {
  it("matches only discoverable people, via peppered hashes", async () => {
    const pepper = (await call(h.app, "GET", "/contacts/pepper", { token: maya.token })).body;
    expect(pepper.algorithm).toBe("sha256");
    const benHash = contactHash("ben@example.com", "email", pepper.pepper as string);
    const strangerHash = contactHash("nobody@example.com", "email", pepper.pepper as string);
    const lookup = await call(h.app, "POST", "/contacts/lookup", { token: maya.token, body: { hashes: [benHash, strangerHash, "junk"] } });
    expect(lookup.body).toEqual([{ hash: benHash, profile: expect.objectContaining({ userId: ben.userId }) }]);

    await call(h.app, "PATCH", "/me", { token: ben.token, body: { discoverable: false } });
    expect((await call(h.app, "POST", "/contacts/lookup", { token: maya.token, body: { hashes: [benHash] } })).body).toEqual([]);
  });

  it("finds phone sign-ins by msisdn hash", async () => {
    await call(h.app, "POST", "/auth/phone/start", { body: { phone: "+14155550199" } });
    await call(h.app, "POST", "/auth/code/verify", { body: { target: "+14155550199", code: h.sms.latest("+14155550199")?.code } });
    const hash = contactHash("14155550199", "msisdn", h.ctx.config.contactPepper);
    expect((await call(h.app, "POST", "/contacts/lookup", { token: maya.token, body: { hashes: [hash] } })).body).toHaveLength(1);
  });

  it("enforces a daily lookup budget", async () => {
    const hashes = Array.from({ length: 1000 }, (_, i) => contactHash(`p${i}@example.com`, "email", "x"));
    for (let i = 0; i < 5; i++) {
      const batch = hashes.map((x) => x.slice(0, 40) + String(i).padStart(3, "0"));
      expect((await call(h.app, "POST", "/contacts/lookup", { token: maya.token, body: { hashes: batch } })).status).toBe(200);
    }
    const over = await call(h.app, "POST", "/contacts/lookup", { token: maya.token, body: { hashes: [hashes[0]] } });
    expect(over.status).toBe(429);
  });
});

describe("GET /events (SSE)", () => {
  it("streams social events to the authenticated person", async () => {
    await h.app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = h.app.server.address() as AddressInfo;
    const unauthorised = await fetch(`http://127.0.0.1:${port}/events?access_token=nope`);
    expect(unauthorised.status).toBe(401);

    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/events?access_token=${ben.token}`, {
      signal: controller.signal,
      headers: { origin: "http://localhost:5173" },
    });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    const reader = res.body!.getReader();
    await call(h.app, "POST", "/friends/requests", { token: maya.token, body: { userId: ben.userId } });

    let text = "";
    while (!text.includes("data: ")) text += new TextDecoder().decode((await reader.read()).value);
    while (!text.includes("\n\n", text.indexOf("data: "))) text += new TextDecoder().decode((await reader.read()).value);
    const data = text.slice(text.indexOf("data: ") + 6, text.indexOf("\n\n", text.indexOf("data: ")));
    expect(JSON.parse(data)).toMatchObject({ type: "friend_request", request: { from: { userId: maya.userId } } });
    controller.abort();
  });
});

describe("SSE lifecycle", () => {
  it("unsubscribes when the client disconnects", async () => {
    const { port } = h.app.server.address() as AddressInfo;
    const [row] = await h.sql<{ id: string }[]>`select id from accounts where user_id = ${ben.userId}`;
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/events?access_token=${ben.token}`, { signal: controller.signal });
    await res.body!.getReader().read();
    expect(h.ctx.bus.subscriberCount(row!.id)).toBe(1);
    controller.abort();
    for (let i = 0; i < 50 && h.ctx.bus.subscriberCount(row!.id) > 0; i++) await new Promise((r) => setTimeout(r, 20));
    expect(h.ctx.bus.subscriberCount(row!.id)).toBe(0);
  });
});
