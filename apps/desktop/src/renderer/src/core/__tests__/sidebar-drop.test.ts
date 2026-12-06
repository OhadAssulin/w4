import type { Sidebar } from "@w4/events";
import { describe, expect, it } from "vitest";
import { createFolder, folderOf } from "../folders";
import { buildSections, summarize } from "../room-model";
import { dropFolder, dropRoom } from "../sidebar-drop";
import { last, snapshot } from "./fixtures";

const base: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
const withFolders = (): Sidebar => {
  let s = createFolder(base, { id: "trips", name: "Trips" });
  s = createFolder(s, { id: "family", name: "Family" });
  return { ...s, folders: s.folders.map((f) => (f.id === "trips" ? { ...f, rooms: ["!a", "!b", "!c"] } : f)) };
};

describe("dropping a conversation", () => {
  it("into Pinned: next to a pinned one, or at the end; out of its folder and Archived", () => {
    const s = { ...withFolders(), pinned: ["!p", "!q"], archived: ["!z"] };
    expect(dropRoom(s, "!a", { kind: "pinned", at: "!q" }).pinned).toEqual(["!p", "!a", "!q"]);
    expect(folderOf(dropRoom(s, "!a", { kind: "pinned" }), "!a")).toBeUndefined();
    expect(dropRoom(s, "!a", { kind: "pinned" }).pinned).toEqual(["!p", "!q", "!a"]);
    expect(dropRoom(s, "!z", { kind: "pinned", at: "!p" }).archived).toEqual([]);
    // Reordering Pinned.
    expect(dropRoom(s, "!p", { kind: "pinned", at: "!q", after: true }).pinned).toEqual(["!q", "!p"]);
    expect(dropRoom(s, "!p", { kind: "pinned", at: "!p" })).toBe(s);
  });
  it("onto a folder's name: into it, keeping how it sorts", () => {
    const s = { ...withFolders(), pinned: ["!p"] };
    const after = dropRoom(s, "!p", { kind: "folder", folderId: "family" });
    expect(after.folders.find((f) => f.id === "family")).toMatchObject({ rooms: ["!p"] });
    expect(after.folders.find((f) => f.id === "family")?.sort).toBeUndefined();
    expect(after.pinned).toEqual([]);
    expect(dropRoom(s, "!a", { kind: "folder", folderId: "trips" })).toBe(s);
    expect(dropRoom(s, "!a", { kind: "folder", folderId: "gone" })).toBe(s);
  });
  it("at a place in a folder: the folder keeps the order you set, from the one it showed", () => {
    const s = withFolders();
    // It showed !c, !a, !b (most recent first); !b goes before !c.
    const after = dropRoom(s, "!b", { kind: "folder", folderId: "trips", at: "!c" }, ["!c", "!a", "!b"]);
    expect(after.folders[0]).toMatchObject({ rooms: ["!b", "!c", "!a"], sort: "manual" });
    // From another folder, after !a in Trips (manual now).
    const moved = dropRoom({ ...after, folders: after.folders.map((f) => (f.id === "family" ? { ...f, rooms: ["!x"] } : f)) }, "!x", { kind: "folder", folderId: "trips", at: "!a", after: true });
    expect(moved.folders.map((f) => f.rooms)).toEqual([["!b", "!c", "!a", "!x"], []]);
  });
  it("into Recent: out of Pinned, its folder and Archived", () => {
    const s = { ...withFolders(), pinned: ["!p"], archived: ["!z"] };
    expect(dropRoom(s, "!p", { kind: "recent" }).pinned).toEqual([]);
    expect(folderOf(dropRoom(s, "!a", { kind: "recent" }), "!a")).toBeUndefined();
    expect(dropRoom(s, "!z", { kind: "recent" }).archived).toEqual([]);
    expect(dropRoom(s, "!loose", { kind: "recent" })).toBe(s);
  });
});

describe("dropping a folder", () => {
  it("next to another folder, into Pinned or out of it", () => {
    let s = withFolders();
    s = createFolder(s, { id: "work", name: "Work" });
    expect(dropFolder(s, "work", { kind: "folder-slot", pinned: false, at: "trips" }).folders.map((f) => f.id)).toEqual(["work", "trips", "family"]);
    expect(dropFolder(s, "trips", { kind: "folder-slot", pinned: false, at: "family", after: true }).folders.map((f) => f.id)).toEqual(["family", "trips", "work"]);
    const pinned = dropFolder(s, "family", { kind: "folder-slot", pinned: true });
    expect(pinned.folders.map((f) => [f.id, Boolean(f.pinned)])).toEqual([["trips", false], ["work", false], ["family", true]]);
    expect(dropFolder(pinned, "family", { kind: "folder-slot", pinned: false, at: "trips" }).folders.map((f) => [f.id, Boolean(f.pinned)])).toEqual([
      ["family", false],
      ["trips", false],
      ["work", false],
    ]);
    expect(dropFolder(s, "trips", { kind: "folder-slot", pinned: false, at: "trips" })).toBe(s);
  });
});

describe("a folder in the order you set", () => {
  it("shows its conversations in that order, not by activity", () => {
    const sidebar: Sidebar = { ...base, folders: [{ id: "t", name: "T", profile: "personal", rooms: ["!a", "!c", "!b"], sort: "manual" }] };
    const rooms = ["!a", "!b", "!c"].map((roomId, i) => summarize(snapshot({ roomId, name: roomId, lastEvent: last({ ts: (i + 1) * 100 }) }), sidebar, () => false));
    expect(buildSections(rooms, sidebar, "personal").folders[0]?.rooms.map((r) => r.roomId)).toEqual(["!a", "!c", "!b"]);
    const recent = { ...sidebar, folders: sidebar.folders.map((f) => ({ ...f, sort: "recent" as const })) };
    expect(buildSections(rooms, recent, "personal").folders[0]?.rooms.map((r) => r.roomId)).toEqual(["!c", "!b", "!a"]);
  });
});
