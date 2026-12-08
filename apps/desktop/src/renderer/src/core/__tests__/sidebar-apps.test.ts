import { ConversationPrefs, type Sidebar } from "@w4/events";
import { describe, expect, it } from "vitest";
import { addFavorite } from "../favorites";
import { DAY_MS } from "../quiet-rooms";
import { buildSections } from "../room-model";
import { addApp, appsIn, closeApps, quietApps, touchApp } from "../sidebar-apps";
import { shows } from "../sidebar-filter";
import { sidebarLists } from "../sidebar-lists";
import { dropApp } from "../sidebar-drop";

const now = Date.UTC(2026, 11, 8);
const base: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
const app = (eventId: string, profile = "personal") => ({ roomId: "!r", eventId, title: `App ${eventId}`, icon: "list", profile });

describe("agents' apps as sidebar tabs", () => {
  it("are added once, to Recent (as new), in their profile", () => {
    const s = addApp(base, app("$a"), now);
    expect(s.apps).toEqual([{ ...app("$a"), openedAt: now, lastActiveAt: now }]);
    expect(addApp(s, app("$a"), now + 5)).toBe(s);
    const two = addApp(s, app("$w", "work"), now);
    expect(appsIn(two, "personal").map((a) => a.eventId)).toEqual(["$a"]);
    // A profile that's gone: Personal's.
    expect(appsIn(addApp(base, app("$x", "gone"), now), "personal").map((a) => a.eventId)).toEqual(["$x"]);
  });
  it("show in Recent, Pinned or Favorites, wherever you put them", () => {
    let s = addApp(addApp(addApp(base, app("$r"), 300), app("$p"), 200), app("$f"), 100);
    s = dropApp(s, "app:$p", { kind: "pinned" });
    s = addFavorite(s, "app:$f");
    const lists = sidebarLists(buildSections([], s, "personal"), s, [], "personal");
    expect(lists.favorites.map((e) => e.key)).toEqual(["app:$f"]);
    expect(lists.pinned.map((e) => e.key)).toEqual(["app:$p"]);
    expect(lists.recent.map((e) => e.key)).toEqual(["app:$r"]);
    // Back to Recent; next to another there, Recent keeps your order from then.
    expect(dropApp(s, "app:$p", { kind: "recent" }).pinned).toEqual([]);
    expect(dropApp(s, "app:$f", { kind: "recent", at: "app:$r" }, ["app:$r"], 42)).toMatchObject({ favorites: [], recent: ["app:$f", "app:$r"], recentAt: 42 });
  });
  it("close out of every list; the apps stay in their conversations", () => {
    const s = { ...addApp(base, app("$a"), now), pinned: ["app:$a", "!x"], favorites: ["app:$a"], recent: ["app:$a"] };
    expect(closeApps(s, ["app:$a"])).toMatchObject({ apps: [], pinned: ["!x"], favorites: [], recent: [] });
    expect(closeApps(base, ["app:$a"])).toBe(base);
  });
  it("note when you open one, at most hourly (it's saved to your account)", () => {
    const s = addApp(base, app("$a"), now);
    expect(touchApp(s, "$a", now + 60_000)).toBe(s);
    expect(touchApp(s, "$a", now + 2 * 60 * 60 * 1000).apps?.[0]?.lastActiveAt).toBe(now + 2 * 60 * 60 * 1000);
  });
  it("close when quiet only if you turned it on (off by default); never pinned ones, favorites, or the one showing", () => {
    const prefs = { ...ConversationPrefs.parse({}), autoDeleteApps: true, deleteAppsSince: now - 365 * DAY_MS };
    expect(ConversationPrefs.parse({})).toMatchObject({ autoDeleteApps: false, deleteAppsAfterDays: 7 });
    let s = base;
    for (const id of ["$old", "$new", "$pin", "$fav", "$open"]) s = addApp(s, app(id), id === "$new" ? now - DAY_MS : now - 30 * DAY_MS);
    s = { ...s, pinned: ["app:$pin"], favorites: ["app:$fav"] };
    expect(quietApps(s, ConversationPrefs.parse({}), now)).toEqual([]);
    expect(quietApps(s, prefs, now, new Set(["app:$open"]))).toEqual(["app:$old"]);
    expect(quietApps(s, { ...prefs, deleteAppsSince: now - DAY_MS }, now)).toEqual([]);
  });
});

describe("the sidebar's filter", () => {
  it("shows everything, or only chats (and folders), apps or websites", () => {
    const kinds = ["room", "folder", "site", "app"] as const;
    expect(kinds.filter((k) => shows("all", k))).toEqual(kinds);
    expect(kinds.filter((k) => shows("chats", k))).toEqual(["room", "folder"]);
    expect(kinds.filter((k) => shows("apps", k))).toEqual(["app"]);
    expect(kinds.filter((k) => shows("sites", k))).toEqual(["site"]);
  });
});
