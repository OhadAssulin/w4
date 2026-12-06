import type { Sidebar } from "@w4/events";
import { describe, expect, it } from "vitest";
import { createFolder, folderOf } from "../folders";
import { orderRecent, placeRecent, recentEntries } from "../recent-order";
import { dropRoom, dropSite } from "../sidebar-drop";

const base: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };

describe("Recent in your order", () => {
  it("is by latest activity until you place something; then new ones go above the rest, which keep their places", () => {
    const byActivity = ["!new", "!c", "!b", "!a"];
    expect(orderRecent(byActivity, (k) => k, undefined)).toEqual(byActivity);
    expect(orderRecent(byActivity, (k) => k, ["!a", "!b", "!c"])).toEqual(["!new", "!a", "!b", "!c"]);
  });
  it("places one next to another, starting from what shows (other profiles' entries kept, out of sight)", () => {
    expect(placeRecent(["!x"], "!a", ["!c", "!b", "!a"], "!c")).toEqual(["!a", "!c", "!b", "!x"]);
    expect(placeRecent(undefined, "!c", ["!c", "!b", "!a"], "!a", true)).toEqual(["!b", "!a", "!c"]);
  });
  it("mixes conversations and a device's open websites", () => {
    const keys = (order?: string[]) => recentEntries([{ roomId: "!a", lastTs: 10 }], [{ id: 7, openedAt: 20 }], order).map((e) => e.key);
    expect(keys()).toEqual(["tab:7", "!a"]);
    expect(keys(["!a", "tab:7"])).toEqual(["!a", "tab:7"]);
  });
  it("keeps websites where they are when you click them: by when they were opened, not last shown", () => {
    // Final Art opened after Kris Sidial's tweet; clicking the tweet (lastActiveAt) must not swap them.
    const sites = [
      { id: 1, openedAt: 100, lastActiveAt: 900 },
      { id: 2, openedAt: 200, lastActiveAt: 300 },
    ];
    expect(recentEntries([], sites, undefined).map((e) => e.key)).toEqual(["tab:2", "tab:1"]);
  });
});

describe("dropping into Recent", () => {
  it("at a place: out of Pinned or its folder, and Recent keeps that order", () => {
    let s = { ...base, pinned: ["!p"] };
    s = createFolder(s, { id: "f", name: "F" }, "!f");
    const shown = ["!c", "!b"];
    const a = dropRoom(s, "!p", { kind: "recent", at: "!c", after: true }, shown);
    expect(a.pinned).toEqual([]);
    expect(a.recent).toEqual(["!c", "!p", "!b"]);
    const b = dropRoom(a, "!f", { kind: "recent", at: "!c" }, ["!c", "!p", "!b"]);
    expect(folderOf(b, "!f")).toBeUndefined();
    expect(b.recent).toEqual(["!f", "!c", "!p", "!b"]);
    // Reordering within Recent.
    expect(dropRoom(b, "!b", { kind: "recent", at: "!f" }, ["!f", "!c", "!p", "!b"]).recent).toEqual(["!b", "!f", "!c", "!p"]);
  });
  it("with no place given, back from Pinned it shows as new (at the top)", () => {
    const s = { ...base, pinned: ["!p"], recent: ["!a", "!p"] };
    expect(dropRoom(s, "!p", { kind: "recent" }).recent).toEqual(["!a"]);
  });
  it("a website: out of Pinned, and its tab placed in Recent", () => {
    const s = { ...base, pinned: ["site:https://a/"] };
    const out = dropSite(s, "site:https://a/", { kind: "recent", at: "!c" }, ["!c"], "tab:3");
    expect(out.pinned).toEqual([]);
    expect(out.recent).toEqual(["tab:3", "!c"]);
  });
});
