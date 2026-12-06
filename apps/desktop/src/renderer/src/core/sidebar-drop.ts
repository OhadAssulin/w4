// What dropping a dragged conversation or folder in the sidebar does to w4.sidebar.
// Pure functions (unit tested); the sidebar's drag layer works out the target.
import type { Sidebar } from "@w4/events";
import { addToFolder, removeFromFolder } from "./folders";

export type DragItem = { kind: "room"; roomId: string } | { kind: "folder"; folderId: string };

export type DropTarget =
  /** Into Pinned: next to a pinned conversation (`at`), or at the end. */
  | { kind: "pinned"; at?: string; after?: boolean }
  /** Into a folder: next to one of its conversations (it then keeps the order you set), or onto its name. */
  | { kind: "folder"; folderId: string; at?: string; after?: boolean }
  /** Out of Pinned, its folder and Archived: back to Recent. */
  | { kind: "recent" }
  /** For a folder: next to another folder (`at`), or last among the pinned folders or the others. */
  | { kind: "folder-slot"; pinned: boolean; at?: string; after?: boolean };

/** `id` moved next to `at` (before it, or after), or to the end. */
function place(list: string[], id: string, at?: string, after?: boolean): string[] {
  if (at === id) return list;
  const rest = list.filter((x) => x !== id);
  const i = at ? rest.indexOf(at) : -1;
  if (i < 0) return [...rest, id];
  rest.splice(after ? i + 1 : i, 0, id);
  return rest;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Drops a conversation. `shown`: the target folder's conversations as the sidebar
 * shows them now (most recent first), the order a folder starts from when you
 * first put one at a particular place in it.
 */
export function dropRoom(sidebar: Sidebar, roomId: string, target: DropTarget, shown: string[] = []): Sidebar {
  const unarchived = sidebar.archived.includes(roomId) ? { ...sidebar, archived: sidebar.archived.filter((id) => id !== roomId) } : sidebar;
  switch (target.kind) {
    case "pinned": {
      const pinned = place(sidebar.pinned, roomId, target.at, target.after);
      if (same(pinned, sidebar.pinned) && unarchived === sidebar) return sidebar;
      return removeFromFolder({ ...unarchived, pinned }, roomId);
    }
    case "folder": {
      const folder = sidebar.folders.find((f) => f.id === target.folderId);
      if (!folder) return sidebar;
      const added = folder.rooms.includes(roomId) ? sidebar : addToFolder(sidebar, roomId, folder.id);
      if (!target.at) return added;
      const now = added.folders.find((f) => f.id === folder.id) ?? folder;
      // From what it showed (or the order already set), with this one where you put it.
      const start = folder.sort === "manual" ? now.rooms : [...shown.filter((id) => now.rooms.includes(id)), ...now.rooms.filter((id) => !shown.includes(id))];
      const rooms = place(start, roomId, target.at, target.after);
      if (folder.sort === "manual" && same(rooms, folder.rooms) && added === sidebar) return sidebar;
      return { ...added, folders: added.folders.map((f) => (f.id === folder.id ? { ...f, rooms, sort: "manual" as const } : f)) };
    }
    case "recent": {
      const pinned = sidebar.pinned.filter((id) => id !== roomId);
      return removeFromFolder(pinned.length === sidebar.pinned.length ? unarchived : { ...unarchived, pinned }, roomId);
    }
    case "folder-slot":
      return sidebar;
  }
}

/** Drops a folder: next to another one, or last in its group; into Pinned or out of it. */
export function dropFolder(sidebar: Sidebar, folderId: string, target: DropTarget): Sidebar {
  const folder = sidebar.folders.find((f) => f.id === folderId);
  if (!folder || target.kind !== "folder-slot" || target.at === folderId) return sidebar;
  const moved = { ...folder, pinned: target.pinned };
  const rest = sidebar.folders.filter((f) => f.id !== folderId);
  const i = target.at ? rest.findIndex((f) => f.id === target.at) : -1;
  // Last in its group: the end of the list (each group shows in list order).
  if (i < 0) return { ...sidebar, folders: [...rest, moved] };
  rest.splice(target.after ? i + 1 : i, 0, moved);
  return { ...sidebar, folders: rest };
}
