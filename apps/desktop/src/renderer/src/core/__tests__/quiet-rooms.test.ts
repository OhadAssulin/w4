import { ConversationPrefs, type Sidebar } from "@w4/events";
import { describe, expect, it } from "vitest";
import { DAY_MS, quietRooms } from "../quiet-rooms";
import { quietSites } from "../quiet-sites";

const now = Date.UTC(2026, 11, 6);
const ago = (days: number) => now - days * DAY_MS;
const base: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
const prefs = (p: Partial<ConversationPrefs> = {}) => ({ ...ConversationPrefs.parse({}), deleteSince: ago(365), ...p });
const rooms = [
  { roomId: "!old", lastActive: ago(31) },
  { roomId: "!recent", lastActive: ago(29) },
  { roomId: "!edge", lastActive: ago(30) },
];

describe("deleting quiet conversations", () => {
  it("is on by default at 30 days, but its clock hasn't started until a device starts it", () => {
    const defaults = ConversationPrefs.parse({});
    expect(defaults).toMatchObject({ autoPin: false, autoDelete: true, deleteAfterDays: 30 });
    expect(quietRooms(rooms, base, defaults, now)).toEqual([]);
  });
  it("picks what's been quiet for the days you chose (30 days to the minute counts)", () => {
    expect(quietRooms(rooms, base, prefs(), now)).toEqual(["!old", "!edge"]);
    expect(quietRooms(rooms, base, prefs({ deleteAfterDays: 7 }), now)).toEqual(["!old", "!recent", "!edge"]);
  });
  it("deletes nothing sooner than the days after its clock started", () => {
    expect(quietRooms(rooms, base, prefs({ deleteSince: ago(10) }), now)).toEqual([]);
    expect(quietRooms(rooms, base, prefs({ deleteSince: ago(30) }), now)).toEqual(["!old", "!edge"]);
  });
  it("keeps favorites", () => {
    expect(quietRooms(rooms, { ...base, favorites: ["!old"] }, prefs(), now)).toEqual(["!edge"]);
  });
  it("keeps pinned ones, those in a pinned folder, and what it's told to keep; folders don't protect", () => {
    const sidebar: Sidebar = {
      ...base,
      pinned: ["!old", "folder:p"],
      folders: [
        { id: "p", name: "Pinned folder", profile: "personal", rooms: ["!edge"] },
        { id: "f", name: "Folder", profile: "personal", rooms: ["!other"] },
      ],
    };
    const all = [...rooms, { roomId: "!other", lastActive: ago(90) }, { roomId: "!open", lastActive: ago(90) }];
    expect(quietRooms(all, sidebar, prefs(), now, new Set(["!open"]))).toEqual(["!other"]);
  });
  it("leaves conversations whose activity isn't known, and does nothing when it's off", () => {
    expect(quietRooms([{ roomId: "!blank", lastActive: Number.MIN_SAFE_INTEGER }], base, prefs(), now)).toEqual([]);
    expect(quietRooms(rooms, base, prefs({ autoDelete: false }), now)).toEqual([]);
  });
});

describe("closing quiet websites", () => {
  const tabs = [
    { id: 1, pinned: false, lastActiveAt: ago(8) },
    { id: 2, pinned: false, lastActiveAt: ago(6) },
    { id: 3, pinned: true, lastActiveAt: ago(90) },
    { id: 4, pinned: false, lastActiveAt: ago(30) },
  ];
  const sites = (p: Partial<ConversationPrefs> = {}) => ({ ...ConversationPrefs.parse({}), deleteSitesSince: ago(365), ...p });
  it("is on by default at 7 days, its own clock not started until a device starts it", () => {
    const defaults = ConversationPrefs.parse({});
    expect(defaults).toMatchObject({ autoDeleteSites: true, deleteSitesAfterDays: 7 });
    expect(quietSites(tabs, defaults, now)).toEqual([]);
  });
  it("closes open ones unused for the days you chose; never pinned ones (favorites are pinned) or the one you're on", () => {
    expect(quietSites(tabs, sites(), now)).toEqual([1, 4]);
    expect(quietSites(tabs, sites({ deleteSitesAfterDays: 10 }), now)).toEqual([4]);
    expect(quietSites(tabs, sites(), now, new Set([4]))).toEqual([1]);
  });
  it("closes nothing sooner than its days after its clock started, or when it's off", () => {
    expect(quietSites(tabs, sites({ deleteSitesSince: ago(3) }), now)).toEqual([]);
    expect(quietSites(tabs, sites({ autoDeleteSites: false }), now)).toEqual([]);
  });
});
