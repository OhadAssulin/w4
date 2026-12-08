// Folders in the sidebar (w4.sidebar `folders`, synced to all your devices).
// A conversation lives in one place: Pinned, one folder, or Recent.
// Pure functions (unit tested).
import { HOME_PROFILE, profileOfFolder, type Sidebar, type SidebarFolder } from "@w4/events";
import { folderPinKey, isFolderPinned } from "./pinned-order";

export const FOLDER_NAME_MAX = 40;

export function newFolderId(): string {
  return `f-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** The folder a conversation is in, if any. */
export function folderOf(sidebar: Sidebar, roomId: string): SidebarFolder | undefined {
  return sidebar.folders.find((f) => f.rooms.includes(roomId));
}

/** The folders in a profile's sidebar, in order. */
export function foldersIn(sidebar: Sidebar, profile: string): SidebarFolder[] {
  return sidebar.folders.filter((f) => profileOfFolder(sidebar, f) === profile);
}

const withoutRoom = (folders: SidebarFolder[], roomId: string) =>
  folders.map((f) => (f.rooms.includes(roomId) ? { ...f, rooms: f.rooms.filter((id) => id !== roomId) } : f));

/** Takes a conversation out of its folder (back to Recent). */
export function removeFromFolder(sidebar: Sidebar, roomId: string): Sidebar {
  return sidebar.folders.some((f) => f.rooms.includes(roomId)) ? { ...sidebar, folders: withoutRoom(sidebar.folders, roomId) } : sidebar;
}

/** Puts a conversation in a folder: out of any other one, and out of Favorites, Pinned and Archived. */
export function addToFolder(sidebar: Sidebar, roomId: string, folderId: string): Sidebar {
  if (!sidebar.folders.some((f) => f.id === folderId)) return sidebar;
  return {
    ...sidebar,
    ...(sidebar.favorites?.includes(roomId) ? { favorites: sidebar.favorites.filter((id) => id !== roomId) } : {}),
    pinned: sidebar.pinned.filter((id) => id !== roomId),
    archived: sidebar.archived.filter((id) => id !== roomId),
    folders: withoutRoom(sidebar.folders, roomId).map((f) => (f.id === folderId ? { ...f, rooms: [...f.rooms, roomId] } : f)),
  };
}

/** A new folder at the end of `profile`'s folders, with `roomId` in it when given. */
export function createFolder(sidebar: Sidebar, folder: { id: string; name: string; profile?: string }, roomId?: string): Sidebar {
  const name = folder.name.trim().slice(0, FOLDER_NAME_MAX);
  if (!name) return sidebar;
  const next = { ...sidebar, folders: [...sidebar.folders, { id: folder.id, name, profile: folder.profile ?? HOME_PROFILE, rooms: [] }] };
  return roomId ? addToFolder(next, roomId, folder.id) : next;
}

export function renameFolder(sidebar: Sidebar, id: string, name: string): Sidebar {
  const clean = name.trim().slice(0, FOLDER_NAME_MAX);
  if (!clean) return sidebar;
  return { ...sidebar, folders: sidebar.folders.map((f) => (f.id === id ? { ...f, name: clean } : f)) };
}

/** Deletes a folder; its conversations go back to Recent. */
export function deleteFolder(sidebar: Sidebar, id: string): Sidebar {
  return { ...sidebar, folders: sidebar.folders.filter((f) => f.id !== id), pinned: sidebar.pinned.filter((k) => k !== folderPinKey(id)) };
}

/** Pins a folder (last in Pinned) or unpins it (back among the other folders, where it was). */
export function setFolderPinned(sidebar: Sidebar, id: string, pinned: boolean): Sidebar {
  const folder = sidebar.folders.find((f) => f.id === id);
  if (!folder || isFolderPinned(sidebar, folder) === pinned) return sidebar;
  const key = folderPinKey(id);
  return {
    ...sidebar,
    folders: sidebar.folders.map((f) => (f.id === id ? { ...f, pinned } : f)),
    pinned: pinned ? [...sidebar.pinned.filter((k) => k !== key), key] : sidebar.pinned.filter((k) => k !== key),
  };
}

/** Its conversations by latest activity, or in the order you set (by dragging them). */
export function setFolderSort(sidebar: Sidebar, id: string, sort: "recent" | "manual"): Sidebar {
  return { ...sidebar, folders: sidebar.folders.map((f) => (f.id === id ? { ...f, sort } : f)) };
}

/** Moves an unpinned folder up (-1) or down (+1) among its profile's other unpinned ones (Pinned has its own order). */
export function moveFolder(sidebar: Sidebar, id: string, by: -1 | 1): Sidebar {
  const folder = sidebar.folders.find((f) => f.id === id);
  if (!folder || isFolderPinned(sidebar, folder)) return sidebar;
  const siblings = foldersIn(sidebar, profileOfFolder(sidebar, folder)).filter((f) => !isFolderPinned(sidebar, f));
  const other = siblings[siblings.indexOf(folder) + by];
  if (!other) return sidebar;
  const [i, j] = [sidebar.folders.indexOf(folder), sidebar.folders.indexOf(other)];
  const folders = [...sidebar.folders];
  folders[i] = other;
  folders[j] = folder;
  return { ...sidebar, folders };
}

/** A profile is gone: its folders move to Personal, with its conversations. */
export function foldersToPersonal(sidebar: Sidebar, profile: string): Sidebar {
  return { ...sidebar, folders: sidebar.folders.map((f) => (f.profile === profile ? { ...f, profile: HOME_PROFILE } : f)) };
}
