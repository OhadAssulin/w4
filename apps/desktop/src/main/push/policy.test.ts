import { describe, expect, it } from "vitest";
import { parseDeepLink } from "../deeplinks";
import {
  AFTER_FLAG,
  BACKGROUND_FLAG,
  backgroundLaunchArgs,
  DEFAULT_PUSH_PREFS,
  keepsNotifyingAfterQuit,
  normalLaunchArgs,
  pushNotification,
  PushPrefsSchema,
  type DevicePush,
  type PushPrefs,
} from "./policy";

const NOW = 1_800_000_000_000;
const push = (p: Partial<DevicePush> = {}): DevicePush => ({
  eventId: "$e1",
  roomId: "!trip:w4.local",
  type: "m.room.encrypted",
  sender: "@noha:w4.local",
  senderName: "Noha",
  roomName: "Knicks trip",
  unread: 1,
  highlight: false,
  body: null,
  invite: false,
  ...p,
});
const prefs = (p: Partial<PushPrefs> = {}): PushPrefs => ({ ...DEFAULT_PUSH_PREFS, kinds: { "!trip:w4.local": "group", "!dm:w4.local": "dm", "!bot:w4.local": "agent" }, ...p });

describe("pushNotification", () => {
  it("says who wrote where, not what, for an encrypted group message", () => {
    expect(pushNotification(prefs(), push(), NOW)).toEqual({ title: "Noha", subtitle: "Knicks trip", body: "New message", roomId: "!trip:w4.local", silent: false });
  });

  it("shows a readable message's text only with full previews", () => {
    const readable = push({ roomId: "!dm:w4.local", roomName: null, body: "Lunch at 12?" });
    expect(pushNotification(prefs(), readable, NOW)).toEqual({ title: "Noha", body: "Lunch at 12?", roomId: "!dm:w4.local", silent: false });
    expect(pushNotification(prefs({ preview: "sender" }), readable, NOW)?.body).toBe("New message");
    expect(pushNotification(prefs({ preview: "none", sound: false }), readable, NOW)).toEqual({ title: "W4", body: "New message", roomId: "!dm:w4.local", silent: true });
  });

  it("follows your switches: off, paused, muted, per kind, mentions only", () => {
    expect(pushNotification(prefs({ enabled: false }), push(), NOW)).toBeNull();
    expect(pushNotification(prefs({ pausedUntil: NOW + 1000 }), push(), NOW)).toBeNull();
    expect(pushNotification(prefs({ pausedUntil: NOW - 1000 }), push(), NOW)).not.toBeNull();
    expect(pushNotification(prefs({ muted: ["!trip:w4.local"] }), push(), NOW)).toBeNull();
    expect(pushNotification(prefs({ direct: false }), push({ roomId: "!dm:w4.local" }), NOW)).toBeNull();
    expect(pushNotification(prefs({ agents: false }), push({ roomId: "!bot:w4.local" }), NOW)).toBeNull();
    expect(pushNotification(prefs({ groups: "off" }), push(), NOW)).toBeNull();
    expect(pushNotification(prefs({ groups: "mentions" }), push(), NOW)).toBeNull();
    expect(pushNotification(prefs({ groups: "mentions" }), push({ highlight: true }), NOW)).not.toBeNull();
  });

  it("treats a room it doesn't know by its name: named is a group, unnamed one-to-one", () => {
    const fresh = push({ roomId: "!new:w4.local" });
    expect(pushNotification(prefs({ groups: "off" }), fresh, NOW)).toBeNull();
    expect(pushNotification(prefs({ groups: "off" }), { ...fresh, roomName: null }, NOW)).toMatchObject({ title: "Noha", body: "New message" });
  });

  it("announces invites, and ignores count-only pushes", () => {
    expect(pushNotification(prefs({ groups: "off" }), push({ type: "m.room.member", invite: true, roomId: "!new:w4.local" }), NOW)).toMatchObject({ title: "Noha", body: "Invited you to Knicks trip" });
    expect(pushNotification(prefs(), push({ eventId: null, roomId: null }), NOW)).toBeNull();
  });

  it("validates what the UI sends", () => {
    expect(PushPrefsSchema.safeParse(prefs()).success).toBe(true);
    expect(PushPrefsSchema.safeParse({ ...prefs(), preview: "everything" }).success).toBe(false);
    expect(PushPrefsSchema.safeParse({ ...prefs(), kinds: { "!r": "bot" } }).success).toBe(false);
  });
});

describe("keepsNotifyingAfterQuit", () => {
  const base = { platform: "darwin", harness: false, devServer: false, forced: false, signedIn: true, keepNotifying: true };
  it("is for a signed-in Mac that wants it, not in the harness or the dev server unless forced", () => {
    expect(keepsNotifyingAfterQuit(base)).toBe(true);
    expect(keepsNotifyingAfterQuit({ ...base, platform: "win32" })).toBe(false);
    expect(keepsNotifyingAfterQuit({ ...base, signedIn: false })).toBe(false);
    expect(keepsNotifyingAfterQuit({ ...base, keepNotifying: false })).toBe(false);
    expect(keepsNotifyingAfterQuit({ ...base, harness: true })).toBe(false);
    expect(keepsNotifyingAfterQuit({ ...base, devServer: true })).toBe(false);
    expect(keepsNotifyingAfterQuit({ ...base, devServer: true, forced: true })).toBe(true);
    expect(keepsNotifyingAfterQuit({ ...base, forced: true, keepNotifying: false })).toBe(false);
  });
});

describe("launch arguments", () => {
  const argv = ["/Applications/W4.app/Contents/MacOS/W4", ".", "w4://room/%21old%3Aw4.local"];
  it("starts the menu bar copy with the flags, without an old link", () => {
    expect(backgroundLaunchArgs(argv, 4242)).toEqual([".", BACKGROUND_FLAG, `${AFTER_FLAG}4242`]);
  });
  it("comes back as normal W4, at the conversation a notification was about", () => {
    const bg = [argv[0]!, ".", BACKGROUND_FLAG, `${AFTER_FLAG}4242`];
    expect(normalLaunchArgs(bg)).toEqual(["."]);
    const link = `w4://room/${encodeURIComponent("!trip:w4.local")}`;
    expect(normalLaunchArgs(bg, link)).toEqual([".", link]);
    expect(parseDeepLink(link)).toEqual({ kind: "room", roomId: "!trip:w4.local" });
  });
});
