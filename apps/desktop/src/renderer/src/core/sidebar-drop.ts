// What dropping a dragged conversation, folder or website in the sidebar does to
// w4.sidebar. Pure functions (unit tested); the sidebar's drag layer works out
// the target. Pinned is one order of all three (pinned-order.ts); Favorites, of
// conversations and websites (favorites.ts).
import type { Sidebar } from "@w4/events";
import { addFavorite, removeFavorite } from "./favorites";
import { addToFolder, removeFromFolder } from "./folders";
import { folderPinKey, place, placeAmong } from "./pinned-order";
import { placeRecent } from "./recent-order";

export type DragItem =
  | { kind: "room"; roomId: string }
  | { kind: "folder"; folderId: string }
  | { kind: "site"; tabId: number; key: string }
  /** An app tab: `key` is "app:<eventId>". */
  | { kind: "app"; key: string };

export type DropTarget =
  /** Into Favorites (a conversation or website): next to one (`at`: a room id or "site:…"), or at the end. */
  | { kind: "favorites"; at?: string; after?: boolean }
  /** Into Pinned: next to something pinned (`at`: a room id, "folder:…" or "site:…"), or at the end. */
  | { kind: "pinned"; at?: string; after?: boolean }
  /** Into a folder: next to one of its conversations (it then keeps the order you set), or onto its name. */
  | { kind: "folder"; folderId: string; at?: string; after?: boolean }
  /**
   * Out of Pinned, its folder and Archived: back to Recent (a folder: back among the
   * other folders); next to something in Recent (`at`: a room id or "tab:<id>"),
   * Recent keeps the order you set.
   */
  | { kind: "recent"; at?: string; after?: boolean }
  /** For a folder: out of Pinned, next to another folder (`at`) or last among them. */
  | { kind: "folder-slot"; at?: string; after?: boolean };

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Drops a conversation. `shown`: the target as the sidebar shows it now: a
 * folder's conversations (most recent first: where its own order starts when you
 * first put one at a particular place), or Favorites', Pinned's or Recent's keys.
 * `now`: placed in Recent, its order is from then (recentAt).
 */
export function dropRoom(sidebar: Sidebar, roomId: string, target: DropTarget, shown: string[] = [], now = Date.now()): Sidebar {
  if (target.kind === "favorites") return addFavorite(sidebar, roomId, shown, target.at, target.after);
  return dropRoomOutside(removeFavorite(sidebar, roomId), roomId, target, shown, now);
}

function dropRoomOutside(sidebar: Sidebar, roomId: string, target: Exclude<DropTarget, { kind: "favorites" }>, shown: string[], now: number): Sidebar {
  const unarchived = sidebar.archived.includes(roomId) ? { ...sidebar, archived: sidebar.archived.filter((id) => id !== roomId) } : sidebar;
  switch (target.kind) {
    case "pinned": {
      const pinned = placeAmong(sidebar.pinned, roomId, shown, target.at, target.after);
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
      const out = removeFromFolder(pinned.length === sidebar.pinned.length ? unarchived : { ...unarchived, pinned }, roomId);
      if (target.at) return { ...out, recent: placeRecent(sidebar.recent, roomId, shown, target.at, target.after), recentAt: now };
      // Back from Pinned or a folder, with no place given: it shows as new (at the top).
      return out.recent?.includes(roomId) ? { ...out, recent: out.recent.filter((k) => k !== roomId) } : out;
    }
    case "folder-slot":
      return sidebar;
  }
}

/** Drops a folder: anywhere in Pinned, or out of it, next to another folder or last among them. */
export function dropFolder(sidebar: Sidebar, folderId: string, target: DropTarget, shown: string[] = []): Sidebar {
  const folder = sidebar.folders.find((f) => f.id === folderId);
  const at = "at" in target ? target.at : undefined;
  if (!folder || at === folderId || at === folderPinKey(folderId)) return sidebar;
  const key = folderPinKey(folderId);
  if (target.kind === "pinned") {
    const pinned = placeAmong(sidebar.pinned, key, shown, target.at, target.after);
    return { ...sidebar, pinned, folders: sidebar.folders.map((f) => (f.id === folderId ? { ...f, pinned: true } : f)) };
  }
  if (target.kind !== "folder-slot" && target.kind !== "recent") return sidebar;
  const moved = { ...folder, pinned: false };
  const rest = sidebar.folders.filter((f) => f.id !== folderId);
  const i = at && target.kind === "folder-slot" ? rest.findIndex((f) => f.id === at) : -1;
  // Last among them: the end of the list (each profile's folders show in list order).
  if (i < 0) rest.push(moved);
  else rest.splice(target.kind === "folder-slot" && target.after ? i + 1 : i, 0, moved);
  return { ...sidebar, folders: rest, pinned: sidebar.pinned.filter((k) => k !== key) };
}

/**
 * A website's place: in Favorites or Pinned (`key`, "site:<url>"; its pin itself is on each
 * device), or in Recent (`recentKey`, "tab:<id>", when dropped next to something there).
 */
export function dropSite(sidebar: Sidebar, key: string, target: DropTarget, shown: string[] = [], recentKey?: string, now = Date.now()): Sidebar {
  if (target.kind === "favorites") return addFavorite(sidebar, key, shown, target.at, target.after);
  const left = removeFavorite(sidebar, key);
  if (target.kind === "pinned") {
    const pinned = placeAmong(left.pinned, key, shown, target.at, target.after);
    return same(pinned, left.pinned) && left === sidebar ? sidebar : { ...left, pinned };
  }
  if (target.kind !== "recent") return sidebar;
  const out = left.pinned.includes(key) ? { ...left, pinned: left.pinned.filter((k) => k !== key) } : left;
  return target.at && recentKey ? { ...out, recent: placeRecent(sidebar.recent, recentKey, shown, target.at, target.after), recentAt: now } : out;
}

/** An app tab's place: in Favorites, in Pinned, or back in Recent (next to something there: Recent's order, from `now`). */
export function dropApp(sidebar: Sidebar, key: string, target: DropTarget, shown: string[] = [], now = Date.now()): Sidebar {
  if (target.kind === "favorites") return addFavorite(sidebar, key, shown, target.at, target.after);
  const left = removeFavorite(sidebar, key);
  if (target.kind === "pinned") {
    const pinned = placeAmong(left.pinned, key, shown, target.at, target.after);
    return same(pinned, left.pinned) && left === sidebar ? sidebar : { ...left, pinned };
  }
  if (target.kind !== "recent") return sidebar;
  const out = left.pinned.includes(key) ? { ...left, pinned: left.pinned.filter((k) => k !== key) } : left;
  if (target.at) return { ...out, recent: placeRecent(sidebar.recent, key, shown, target.at, target.after), recentAt: now };
  return out.recent?.includes(key) ? { ...out, recent: out.recent.filter((k) => k !== key) } : out;
}
