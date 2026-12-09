import type { SidebarApp } from "@w4/events";
import { describe, expect, it } from "vitest";
import type { OldWebTab } from "../../../../shared/ipc";
import { openTabs } from "../open-tabs";
import type { FolderSection } from "../room-model";
import type { SidebarLists } from "../sidebar-lists";
import { usageKey, withUse } from "../tab-usage";
import type { RoomSummary } from "../types";

const room = (roomId: string, lastTs: number) => ({ roomId, lastTs }) as RoomSummary;
const site = (id: number, lastActiveAt: number, openedAt = lastActiveAt) => ({ id, lastActiveAt, openedAt }) as OldWebTab;
const app = (eventId: string, lastActiveAt: number, openedAt = lastActiveAt) => ({ eventId, roomId: "!r", title: eventId, lastActiveAt, openedAt }) as SidebarApp;

function lists(over: Partial<SidebarLists>): SidebarLists {
  return { favorites: [], pinned: [], recent: [], ...over };
}

describe("the phone's tab switcher", () => {
  it("shows what you used last first, then what you never opened here, by its latest activity", () => {
    const used: Record<string, number> = { "!a": 500, "!c": 900 };
    const l = lists({
      pinned: [{ key: "!a", kind: "room", room: room("!a", 10) }],
      recent: [
        { key: "!b", kind: "room", room: room("!b", 800) },
        { key: "!c", kind: "room", room: room("!c", 20) },
        { key: "!d", kind: "room", room: room("!d", 30) },
      ],
    });
    expect(openTabs(l, [], (k) => used[k] ?? 0).map((t) => t.key)).toEqual(["!c", "!a", "!b", "!d"]);
  });
  it("takes in favorites, pinned folders and other folders, each conversation once", () => {
    const inFolder: FolderSection = { folder: { id: "f", name: "Work" } as FolderSection["folder"], rooms: [room("!f", 40), room("!p", 1)] };
    const l = lists({
      favorites: [{ key: "!fav", kind: "room", room: room("!fav", 5) }],
      pinned: [{ key: "folder:f", kind: "folder", section: inFolder }],
      recent: [{ key: "!r", kind: "room", room: room("!r", 3) }],
    });
    const other: FolderSection = { folder: { id: "g", name: "Home" } as FolderSection["folder"], rooms: [room("!g", 2), room("!f", 40)] };
    expect(openTabs(l, [other], () => 0).map((t) => t.key)).toEqual(["!f", "!fav", "!r", "!g", "!p"]);
  });
  it("mixes websites and app tabs, by when they were last on screen", () => {
    const l = lists({
      recent: [
        { key: "tab:7", kind: "site", tab: site(7, 300) },
        { key: "app:$x", kind: "app", app: app("$x", 100) },
        { key: "!a", kind: "room", room: room("!a", 999) },
      ],
    });
    const used: Record<string, number> = { "!a": 200, "app:$x": 400 };
    expect(openTabs(l, [], (k) => used[k] ?? 0).map((t) => t.key)).toEqual(["app:$x", "site:7", "!a"]);
  });
  it("keys what's on screen, and keeps the newest few", () => {
    expect(usageKey({ type: "room", roomId: "!a" }, null)).toBe("!a");
    expect(usageKey({ type: "app", roomId: "!a", eventId: "$e" }, null)).toBe("app:$e");
    expect(usageKey({ type: "oldweb" }, 4)).toBe("site:4");
    expect(usageKey({ type: "oldweb" }, null)).toBeNull();
    expect(usageKey({ type: "home" }, 4)).toBeNull();
    expect(withUse({ a: 1, b: 2, c: 3 }, "d", 4, 3)).toEqual({ b: 2, c: 3, d: 4 });
    expect(withUse({ a: 1, b: 2 }, "a", 9, 3)).toEqual({ b: 2, a: 9 });
  });
});
