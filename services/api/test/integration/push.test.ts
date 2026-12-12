import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { call, createHarness, resetDatabase, signUp, type Harness, type TestUser } from "../helpers.js";

let h: Harness;
let maya: TestUser;
let ben: TestUser;
let port: number;

beforeAll(async () => {
  h = await createHarness();
  await h.app.listen({ port: 0, host: "127.0.0.1" });
  port = (h.app.server.address() as AddressInfo).port;
});
afterAll(() => h.close());
beforeEach(async () => {
  await resetDatabase(h.sql);
  maya = await signUp(h, "maya@example.com", { displayName: "Maya Cohen", handle: "maya" });
  ben = await signUp(h, "ben@example.com", { displayName: "Ben Levi", handle: "ben" });
});

const register = (user: TestUser) => call(h.app, "PUT", "/push/devices/mac", { token: user.token, body: { deviceId: "IGNORED", name: "Maya's Mac" } });
const notify = (devices: { app_id: string; pushkey: string; tweaks?: Record<string, unknown> }[], extra: Record<string, unknown> = {}) =>
  call(h.app, "POST", "/_matrix/push/v1/notify", {
    body: {
      notification: {
        event_id: "$ev1",
        room_id: "!trip:w4.test",
        type: "m.room.encrypted",
        sender: ben.userId,
        sender_display_name: "Ben Levi",
        room_name: "Knicks trip",
        content: { algorithm: "m.megolm.v1.aes-sha2", ciphertext: "secret" },
        counts: { unread: 2 },
        devices,
        ...extra,
      },
    },
  });

/** Reads SSE `data:` lines from a stream until `n` arrived. */
async function readData(res: Response, n: number): Promise<unknown[]> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const out: unknown[] = [];
  while (out.length < n) {
    text += decoder.decode((await reader.read()).value, { stream: true });
    let idx: number;
    while ((idx = text.indexOf("\n\n")) >= 0) {
      const block = text.slice(0, idx);
      text = text.slice(idx + 2);
      const line = block.split("\n").find((l) => l.startsWith("data: "));
      if (line) out.push(JSON.parse(line.slice(6)));
    }
  }
  return out;
}

describe("PUT /push/devices/mac", () => {
  it("registers the token's own device once, with a stable pushkey and the gateway Synapse calls", async () => {
    expect((await call(h.app, "PUT", "/push/devices/mac", { body: {} })).status).toBe(401);
    const first = await register(maya);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ deviceId: "TESTDEVICE", appId: "chat.w4.mac", gatewayUrl: "http://host.docker.internal:8787/_matrix/push/v1/notify" });
    expect(String(first.body.pushkey)).toMatch(/^[\w-]{43}$/);
    const again = await register(maya);
    expect(again.body.pushkey).toBe(first.body.pushkey);
    const [count] = await h.sql<{ n: number }[]>`select count(*)::int as n from push_devices`;
    expect(count!.n).toBe(1);
  });
});

describe("push gateway → stream", () => {
  it("relays a notification to the device's stream without the message text", async () => {
    const pushkey = String((await register(maya)).body.pushkey);
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/push/stream?deviceId=TESTDEVICE`, { headers: { authorization: `Bearer ${maya.token}` }, signal: controller.signal });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reading = readData(res, 1);
    await new Promise((r) => setTimeout(r, 50));
    const sent = await notify([{ app_id: "chat.w4.mac", pushkey, tweaks: { highlight: true } }]);
    expect(sent.status).toBe(200);
    expect(sent.body).toEqual({ rejected: [] });
    const [push] = await reading;
    expect(push).toEqual({
      eventId: "$ev1",
      roomId: "!trip:w4.test",
      type: "m.room.encrypted",
      sender: ben.userId,
      senderName: "Ben Levi",
      roomName: "Knicks trip",
      unread: 2,
      highlight: true,
      body: null,
      invite: false,
    });
    controller.abort();
  });

  it("rejects unknown pushkeys and other apps' devices, so Synapse drops those pushers", async () => {
    const sent = await notify([
      { app_id: "chat.w4.mac", pushkey: "not-registered" },
      { app_id: "im.vector.app", pushkey: "element" },
    ]);
    expect(sent.body.rejected).toEqual(["element", "not-registered"]);
    expect((await call(h.app, "POST", "/_matrix/push/v1/notify", { body: { hello: 1 } })).status).toBe(400);
  });

  it("only opens a stream for your own registered device", async () => {
    await register(maya);
    const none = await fetch(`http://127.0.0.1:${port}/push/stream?deviceId=TESTDEVICE`, { headers: { authorization: `Bearer ${ben.token}` } });
    expect(none.status).toBe(404);
    const anon = await fetch(`http://127.0.0.1:${port}/push/stream?deviceId=TESTDEVICE`);
    expect(anon.status).toBe(401);
  });

  it("forgets a removed device: its pushes are rejected", async () => {
    const pushkey = String((await register(maya)).body.pushkey);
    const removed = await call(h.app, "DELETE", "/push/devices/mac/TESTDEVICE", { token: maya.token });
    expect(removed.body).toEqual({ removed: true });
    expect((await notify([{ app_id: "chat.w4.mac", pushkey }])).body.rejected).toEqual([pushkey]);
  });
});
