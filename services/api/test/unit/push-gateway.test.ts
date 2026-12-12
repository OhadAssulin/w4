import { describe, expect, it } from "vitest";
import { devicePush, MAC_APP_ID, NotifyRequest, splitDevices } from "../../src/push/gateway.js";

const base = {
  event_id: "$e1",
  room_id: "!r:w4.test",
  sender: "@noha:w4.test",
  sender_display_name: "Noha",
  room_name: "Knicks trip",
  counts: { unread: 3 },
};
const req = (n: Record<string, unknown>, devices = [{ app_id: MAC_APP_ID, pushkey: "pk1" }]) =>
  NotifyRequest.parse({ notification: { ...n, devices } });

describe("devicePush", () => {
  it("never carries text from an encrypted room", () => {
    const p = devicePush(req({ ...base, type: "m.room.encrypted", content: { algorithm: "m.megolm.v1.aes-sha2", ciphertext: "xyz" } }), false);
    expect(p).toEqual({
      eventId: "$e1",
      roomId: "!r:w4.test",
      type: "m.room.encrypted",
      sender: "@noha:w4.test",
      senderName: "Noha",
      roomName: "Knicks trip",
      unread: 3,
      highlight: false,
      body: null,
      invite: false,
    });
  });

  it("keeps an unencrypted message's text (trimmed, at most 500 characters)", () => {
    const p = devicePush(req({ ...base, type: "m.room.message", content: { msgtype: "m.text", body: `  ${"a".repeat(600)} ` } }), true);
    expect(p.body).toHaveLength(500);
    expect(p.highlight).toBe(true);
  });

  it("marks invites and falls back to the alias for the room's name", () => {
    const p = devicePush(req({ ...base, room_name: null, room_alias: "#trip:w4.test", type: "m.room.member", content: { membership: "invite" } }), false);
    expect(p.invite).toBe(true);
    expect(p.roomName).toBe("#trip:w4.test");
  });

  it("passes count-only pushes (read elsewhere) as just the unread count", () => {
    const p = devicePush(req({ counts: { unread: 0 } }), false);
    expect(p).toMatchObject({ eventId: null, roomId: null, unread: 0, body: null, invite: false });
  });
});

describe("splitDevices", () => {
  it("keeps the Mac app's devices with their highlight tweak and rejects others", () => {
    const r = req(base, [
      { app_id: MAC_APP_ID, pushkey: "a", tweaks: { highlight: true } } as never,
      { app_id: "im.vector.app", pushkey: "b" },
    ]);
    expect(splitDevices(r)).toEqual({ ours: [{ pushkey: "a", highlight: true }], foreign: ["b"] });
  });

  it("refuses something that isn't a notification", () => {
    expect(NotifyRequest.safeParse({ notification: {} }).success).toBe(false);
    expect(NotifyRequest.safeParse({}).success).toBe(false);
  });
});
