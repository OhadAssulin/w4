import { Sidebar } from "@w4/events";
import { describe, expect, it } from "vitest";
import { addToFolder, createFolder, deleteFolder, folderOf, foldersIn, moveFolder, removeFromFolder, renameFolder, setFolderPinned } from "../folders";
import { parseSidebar } from "../matrix/content";
import { buildSections, moveToWorkspace, removeProfile, setArchived, summarize, togglePin } from "../room-model";
import { last, snapshot } from "./fixtures";

const base: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };
const work = { id: "work", name: "Work", color: "#b07a3a" };
const profiles = [{ id: "personal", name: "Personal", color: "#5b7fb8" }, work];

describe("folders", () => {
  it("creates a folder with the conversation it came from, out of Pinned and Archived", () => {
    const s = createFolder({ ...base, pinned: ["!a"], archived: ["!b"] }, { id: "f1", name: "  Trips ", profile: "personal" }, "!a");
    expect(s.folders).toEqual([{ id: "f1", name: "Trips", profile: "personal", rooms: ["!a"] }]);
    expect(s.pinned).toEqual([]);
    expect(folderOf(s, "!a")?.name).toBe("Trips");
    expect(createFolder(base, { id: "f2", name: "   " })).toBe(base);
  });
  it("keeps a conversation in one folder at most", () => {
    let s = createFolder(base, { id: "f1", name: "Trips" }, "!a");
    s = createFolder(s, { id: "f2", name: "Family" });
    s = addToFolder(s, "!a", "f2");
    expect(s.folders.map((f) => f.rooms)).toEqual([[], ["!a"]]);
    expect(addToFolder(s, "!a", "missing")).toBe(s);
    expect(removeFromFolder(s, "!a").folders.map((f) => f.rooms)).toEqual([[], []]);
  });
  it("pinning, archiving or moving to another profile takes it out of its folder", () => {
    const s = createFolder(base, { id: "f1", name: "Trips" }, "!a");
    expect(folderOf(togglePin(s, "!a"), "!a")).toBeUndefined();
    expect(togglePin(s, "!a").pinned).toEqual(["!a"]);
    expect(folderOf(setArchived(s, "!a", true), "!a")).toBeUndefined();
    expect(folderOf(setArchived(s, "!a", false), "!a")?.id).toBe("f1");
    expect(folderOf(moveToWorkspace({ ...s, profiles }, "!a", "work"), "!a")).toBeUndefined();
  });
  it("renames, deletes and reorders within a profile", () => {
    let s: Sidebar = { ...base, profiles };
    s = createFolder(s, { id: "a", name: "A" });
    s = createFolder(s, { id: "w", name: "W", profile: "work" });
    s = createFolder(s, { id: "b", name: "B" });
    expect(renameFolder(s, "a", " Alpha ").folders[0]?.name).toBe("Alpha");
    expect(renameFolder(s, "a", " ")).toBe(s);
    // B moves up past A; the Work folder in between isn't in Personal's list.
    expect(moveFolder(s, "b", -1).folders.map((f) => f.id)).toEqual(["b", "w", "a"]);
    expect(moveFolder(s, "a", -1)).toBe(s);
    expect(foldersIn(s, "work").map((f) => f.id)).toEqual(["w"]);
    expect(deleteFolder(s, "a").folders.map((f) => f.id)).toEqual(["w", "b"]);
  });
  it("pins a folder last in Pinned, unpins it where it was among the others; Move up/down skips Pinned", () => {
    let s: Sidebar = { ...base, pinned: ["!p"] };
    for (const id of ["a", "b", "c"]) s = createFolder(s, { id, name: id.toUpperCase() });
    s = setFolderPinned(s, "a", true);
    expect(s.pinned).toEqual(["!p", "folder:a"]);
    expect(s.folders.find((f) => f.id === "a")?.pinned).toBe(true);
    expect(setFolderPinned(s, "a", true)).toBe(s);
    s = setFolderPinned(s, "b", true);
    expect(s.pinned).toEqual(["!p", "folder:a", "folder:b"]);
    // Unpinned c has no unpinned neighbours to swap with; pinned ones move in Pinned's order instead.
    expect(moveFolder(s, "c", -1)).toBe(s);
    expect(moveFolder(s, "a", 1)).toBe(s);
    const unpinned = setFolderPinned(s, "a", false);
    expect(unpinned.pinned).toEqual(["!p", "folder:b"]);
    expect(unpinned.folders.map((f) => [f.id, Boolean(f.pinned)])).toEqual([["a", false], ["b", true], ["c", false]]);
    expect(deleteFolder(s, "b").pinned).toEqual(["!p", "folder:a"]);
    // Its conversations stay in it.
    expect(setFolderPinned(createFolder(base, { id: "t", name: "T" }, "!a"), "t", true).folders[0]?.rooms).toEqual(["!a"]);
  });
  it("a deleted profile's folders move to Personal", () => {
    const s = createFolder({ ...base, profiles, workspaces: { "!a": "work" } }, { id: "w", name: "W", profile: "work" }, "!a");
    const after = removeProfile(s, profiles, "work");
    expect(foldersIn(after, "personal").map((f) => f.rooms)).toEqual([["!a"]]);
  });
  it("a folder that doesn't parse is dropped, the rest of the sidebar kept", () => {
    const parsed = parseSidebar({ pinned: ["!p"], folders: [{ id: "ok", name: "Fine", rooms: ["!a"] }, { id: "BAD ID", name: "" }] });
    expect(parsed.pinned).toEqual(["!p"]);
    expect(parsed.folders).toEqual([{ id: "ok", name: "Fine", profile: "personal", rooms: ["!a"] }]);
    expect(Sidebar.parse({}).folders).toEqual([]);
  });
});

describe("sections with folders", () => {
  const noAgents = () => false;
  const sidebar: Sidebar = {
    ...base,
    profiles,
    pinned: ["!p"],
    workspaces: { "!w": "work" },
    folders: [
      { id: "trips", name: "Trips", profile: "personal", rooms: ["!b", "!a", "!p", "!w", "!gone"] },
      { id: "empty", name: "Empty", profile: "personal", rooms: [] },
      { id: "top", name: "Top", profile: "personal", rooms: ["!c"], pinned: true },
      { id: "wf", name: "Work folder", profile: "work", rooms: [] },
    ],
  };
  const rooms = ["!a", "!b", "!c", "!p", "!w"].map((roomId, i) => summarize(snapshot({ roomId, name: roomId, lastEvent: last({ ts: (i + 1) * 100 }) }), sidebar, noAgents));
  it("puts folder conversations under their folder, most recent first, not in Recent", () => {
    const s = buildSections(rooms, sidebar, "personal");
    expect(s.folders.map((f) => [f.folder.id, f.rooms.map((r) => r.roomId)])).toEqual([
      ["trips", ["!b", "!a"]],
      ["empty", []],
    ]);
    // A pinned folder is in Pinned, with its conversations.
    expect(s.pinnedFolders.map((f) => [f.folder.id, f.rooms.map((r) => r.roomId)])).toEqual([["top", ["!c"]]]);
    // A pinned conversation wins over a folder; another profile's room isn't in this profile's folder.
    expect(s.pinned.map((r) => r.roomId)).toEqual(["!p"]);
    expect(s.recent.map((r) => r.roomId)).toEqual([]);
  });
  it("shows each profile its own folders", () => {
    const s = buildSections(rooms, sidebar, "work");
    expect(s.folders.map((f) => f.folder.id)).toEqual(["wf"]);
    expect(s.recent.map((r) => r.roomId)).toEqual(["!w"]);
  });
});
