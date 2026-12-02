import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { jwtVerify } from "jose";
import { livekitRoomFor } from "../../src/calls/routes.js";
import { call, createHarness, resetDatabase, signUp, type Harness } from "../helpers.js";

const LIVEKIT = { LIVEKIT_API_KEY: "w4test", LIVEKIT_API_SECRET: "livekit-test-secret-0123456789abcdef" };
const ROOM = "!lunch:w4.test";
let h: Harness;

beforeAll(async () => {
  h = await createHarness({ config: LIVEKIT });
});
afterAll(() => h.close());
beforeEach(() => resetDatabase(h.sql));

describe("call tokens", () => {
  it("lets room members into that room's LiveKit room as <user>:<device>", async () => {
    const maya = await signUp(h, "maya@example.com");
    h.matrix.joined.set(maya.userId, new Set([ROOM]));
    const res = await call(h.app, "POST", "/calls/token", { token: maya.token, body: { roomId: ROOM } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ room: livekitRoomFor(ROOM), identity: `${maya.userId}:TESTDEVICE` });
    const { payload } = await jwtVerify(String(res.body.token), new TextEncoder().encode(LIVEKIT.LIVEKIT_API_SECRET));
    expect(payload).toMatchObject({
      iss: "w4test",
      sub: `${maya.userId}:TESTDEVICE`,
      video: { room: livekitRoomFor(ROOM), roomJoin: true, canPublish: true, canSubscribe: true },
    });
    expect(livekitRoomFor(ROOM)).not.toContain("lunch");
    // Room version 12 ids have no server part.
    const v12 = "!3kYvEgbD9xE8pL0aQzWbRmT5uNcXhJf2sKoLiA7dPq";
    h.matrix.joined.get(maya.userId)?.add(v12);
    expect((await call(h.app, "POST", "/calls/token", { token: maya.token, body: { roomId: v12 } })).status).toBe(200);
  });

  it("refuses people who aren't in the room, and anonymous callers", async () => {
    const ben = await signUp(h, "ben@example.com");
    const res = await call(h.app, "POST", "/calls/token", { token: ben.token, body: { roomId: ROOM } });
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe("not_in_room");
    expect((await call(h.app, "POST", "/calls/token", { body: { roomId: ROOM } })).status).toBe(401);
    expect((await call(h.app, "POST", "/calls/token", { token: ben.token, body: { roomId: "not-a-room" } })).status).toBe(400);
  });

  it("reports calls as disabled without LiveKit keys", async () => {
    const plain = await createHarness();
    try {
      const noa = await signUp(plain, "noa@example.com");
      const res = await call(plain.app, "POST", "/calls/token", { token: noa.token, body: { roomId: ROOM } });
      expect(res.status).toBe(404);
    } finally {
      await plain.close();
    }
  });
});
