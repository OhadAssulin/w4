import { describe, expect, it } from "vitest";
import { isPaused, notificationText, pauseLabel, shouldNotify, tomorrowMorning, type NotifyContext } from "../notify-policy";
import { DEFAULT_NOTIFY_PREFS, type NotifyPrefs } from "../preferences";
import { last } from "./fixtures";

const NOW = new Date(2026, 11, 3, 21, 0).getTime();
const ctx = (patch: Partial<NotifyContext> = {}): NotifyContext => ({
  kind: "dm",
  roomName: "Maya",
  preview: last({ body: "Dinner on Thursday?" }),
  mentionsMe: false,
  muted: false,
  viewing: false,
  focused: true,
  ageMs: 500,
  now: NOW,
  ...patch,
});
const prefs = (patch: Partial<NotifyPrefs> = {}): NotifyPrefs => ({ ...DEFAULT_NOTIFY_PREFS, ...patch });

describe("shouldNotify", () => {
  it("notifies for new messages from others while you're elsewhere", () => {
    expect(shouldNotify(prefs(), ctx())).toBe(true);
    expect(shouldNotify(prefs(), ctx({ viewing: true, focused: false }))).toBe(true);
    expect(shouldNotify(prefs(), ctx({ viewing: true, focused: true }))).toBe(false);
    expect(shouldNotify(prefs(), ctx({ preview: last({ isMine: true }) }))).toBe(false);
    expect(shouldNotify(prefs(), ctx({ ageMs: 5 * 60_000 }))).toBe(false);
    expect(shouldNotify(prefs({ enabled: false }), ctx())).toBe(false);
  });

  it("follows the per-kind choices", () => {
    expect(shouldNotify(prefs({ direct: false }), ctx())).toBe(false);
    expect(shouldNotify(prefs({ agents: false }), ctx({ kind: "agent" }))).toBe(false);
    expect(shouldNotify(prefs({ groups: "off" }), ctx({ kind: "group" }))).toBe(false);
    expect(shouldNotify(prefs({ groups: "mentions" }), ctx({ kind: "group" }))).toBe(false);
    expect(shouldNotify(prefs({ groups: "mentions" }), ctx({ kind: "activity", mentionsMe: true }))).toBe(true);
    expect(shouldNotify(prefs({ calls: false }), ctx({ preview: last({ kind: "call", body: "Call" }) }))).toBe(false);
  });

  it("stays quiet in muted conversations and while paused, except for approvals", () => {
    const approval = last({ kind: "approval", body: "Buy the Lisbon tickets" });
    expect(shouldNotify(prefs(), ctx({ muted: true }))).toBe(false);
    expect(shouldNotify(prefs(), ctx({ muted: true, preview: approval }))).toBe(true);
    expect(shouldNotify(prefs({ approvals: false }), ctx({ preview: approval }))).toBe(false);
    expect(shouldNotify(prefs({ pausedUntil: NOW + 60_000 }), ctx())).toBe(false);
    expect(shouldNotify(prefs({ pausedUntil: NOW - 1 }), ctx())).toBe(true);
    expect(isPaused(prefs({ pausedUntil: null }), NOW)).toBe(false);
  });
});

describe("notificationText", () => {
  it("names the sender, adds the group, and shows the message", () => {
    expect(notificationText(prefs(), ctx())).toEqual({ title: "Maya", subtitle: undefined, body: "Dinner on Thursday?" });
    expect(notificationText(prefs(), ctx({ kind: "group", roomName: "Lisbon trip" }))).toEqual({ title: "Maya", subtitle: "Lisbon trip", body: "Dinner on Thursday?" });
    expect(notificationText(prefs(), ctx({ preview: last({ kind: "voice", body: "0:07" }) })).body).toBe("🎤 Voice message (0:07)");
  });

  it("hides content when asked", () => {
    expect(notificationText(prefs({ preview: "sender" }), ctx())).toEqual({ title: "Maya", subtitle: undefined, body: "New message" });
    expect(notificationText(prefs({ preview: "none" }), ctx({ kind: "group", roomName: "Secret" }))).toEqual({ title: "W4", body: "New message" });
  });

  it("calls out approvals", () => {
    const text = notificationText(prefs(), ctx({ preview: last({ kind: "approval", body: "Buy the Lisbon tickets", senderName: "Cartwise" }) }));
    expect(text).toMatchObject({ title: "Needs your approval", body: "Cartwise: Buy the Lisbon tickets" });
  });
});

describe("pausing", () => {
  it("ends tomorrow at 8:00 and says so", () => {
    const until = tomorrowMorning(NOW);
    expect(new Date(until).getHours()).toBe(8);
    expect(pauseLabel(until, NOW)).toMatch(/^Until tomorrow, /);
    expect(pauseLabel(NOW + 3_600_000, NOW)).toMatch(/^Until 10/);
  });
});
