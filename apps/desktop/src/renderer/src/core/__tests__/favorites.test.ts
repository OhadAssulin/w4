import type { Sidebar } from "@w4/events";
import { describe, expect, it } from "vitest";
import type { OldWebTab } from "../../../../shared/ipc";
import { addFavorite, favoriteColumns, favoriteToPinned, removeFavorite } from "../favorites";
import { createFolder, folderOf } from "../folders";
import { buildSections, setArchived, summarize } from "../room-model";
import { sidebarLists } from "../sidebar-lists";
import { dropRoom, dropSite } from "../sidebar-drop";
import { last, snapshot } from "./fixtures";

const base: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
const tab = (id: number, url: string, patch: Partial<OldWebTab> = {}): OldWebTab => ({
  id,
  title: url,
  url,
  favicon: null,
  loading: false,
  canGoBack: false,
  canGoForward: false,
  pinned: true,
  pinnedUrl: url,
  sleeping: false,
  workspace: "personal",
  lastActiveAt: 1,
  openedAt: 1,
  ...patch,
});

describe("favorites", () => {
  it("are laid out like Arc's: a row of up to three, two by two, then rows of three", () => {
    expect([1, 2, 3, 4, 5, 6].map(favoriteColumns)).toEqual([1, 2, 3, 2, 3, 3]);
  });
  it("take a conversation out of Pinned, its folder, Archived and Recent's order", () => {
    let s: Sidebar = { ...createFolder(base, { id: "trips", name: "Trips" }), pinned: ["!p"], archived: ["!z"], recent: ["!r", "!x"] };
    s = { ...s, folders: s.folders.map((f) => ({ ...f, rooms: ["!f"] })) };
    for (const id of ["!p", "!f", "!z", "!r"]) {
      const out = addFavorite(s, id);
      expect(out.favorites).toEqual([id]);
      expect([...out.pinned, ...out.archived, ...(out.recent ?? [])]).not.toContain(id);
      expect(folderOf(out, id)).toBeUndefined();
    }
  });
  it("go last, or next to one you dropped them on; other profiles' stay out of sight", () => {
    const s = { ...base, favorites: ["!a", "!b", "!work"] };
    expect(addFavorite(s, "!c", ["!a", "!b"]).favorites).toEqual(["!a", "!b", "!c", "!work"]);
    expect(addFavorite(s, "!c", ["!a", "!b"], "!a").favorites).toEqual(["!c", "!a", "!b", "!work"]);
    expect(addFavorite(s, "!a", ["!a", "!b"], "!b", true).favorites).toEqual(["!b", "!a", "!work"]);
    expect(addFavorite(s, "!c", []).favorites).toEqual(["!c", "!a", "!b", "!work"]);
    // Already there, in the same place: nothing to save.
    expect(addFavorite(s, "!b", ["!a", "!b"], "!a", true)).toBe(s);
  });
  it("leave for Pinned (first) from their menu; dragging one elsewhere takes it out", () => {
    const s = { ...base, favorites: ["!a", "site:https://mail.example/"], pinned: ["!p"] };
    expect(favoriteToPinned(s, "!a", ["!p"])).toMatchObject({ favorites: ["site:https://mail.example/"], pinned: ["!a", "!p"] });
    expect(removeFavorite(s, "!nope")).toBe(s);
    expect(dropRoom(s, "!a", { kind: "pinned", at: "!p", after: true }, ["!p"])).toMatchObject({ favorites: ["site:https://mail.example/"], pinned: ["!p", "!a"] });
    expect(dropRoom(s, "!a", { kind: "recent" }).favorites).toEqual(["site:https://mail.example/"]);
    expect(dropSite(s, "site:https://mail.example/", { kind: "pinned" }, ["!p"])).toMatchObject({ favorites: ["!a"], pinned: ["!p", "site:https://mail.example/"] });
    expect(dropSite(base, "site:https://mail.example/", { kind: "favorites" }).favorites).toEqual(["site:https://mail.example/"]);
    expect(setArchived(s, "!a", true).favorites).toEqual(["site:https://mail.example/"]);
  });
  it("show only above Pinned, in your order: conversations and pinned websites of this profile", () => {
    const sidebar: Sidebar = { ...base, favorites: ["site:https://mail.example/", "!b", "!work"], pinned: ["!b", "!p"], workspaces: { "!work": "work" } };
    const rooms = ["!b", "!p", "!r", "!work"].map((roomId) => summarize(snapshot({ roomId, lastEvent: last({ ts: 5 }) }), sidebar, () => false));
    const sections = buildSections(rooms, sidebar, "personal");
    const tabs = [tab(1, "https://mail.example/"), tab(2, "https://docs.example/"), tab(3, "https://news.example/", { pinned: false, pinnedUrl: null })];
    const lists = sidebarLists(sections, sidebar, tabs, "personal");
    expect(lists.favorites.map((e) => e.key)).toEqual(["site:https://mail.example/", "!b"]);
    expect(lists.pinned.map((e) => e.key)).toEqual(["!p", "site:https://docs.example/"]);
    expect(lists.recent.map((e) => e.key)).toEqual(["!r", "tab:3"]);
  });
});
