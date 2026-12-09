// w4.sidebar account data: pins, workspaces, folders, archive, muted rooms (private to the user).
import { W4, type Sidebar, type SidebarProfile, type Workspace } from "@w4/events";
import { useRooms } from "@/stores/rooms";
import type { SidebarApp } from "@w4/events";
import { addFavorite, favoriteToPinned } from "../favorites";
import { addApp, closeApps, refreshApp, touchApp } from "../sidebar-apps";
import { setTabName } from "../tab-names";
import { addToFolder, createFolder, deleteFolder, moveFolder, newFolderId, removeFromFolder, renameFolder, setFolderPinned, setFolderSort } from "../folders";
import { moveToWorkspace, removeProfile, setArchived, setMuted, togglePin } from "../room-model";
import { dropApp, dropFolder, dropRoom, dropSite, type DropTarget } from "../sidebar-drop";
import { mx } from "./client";
import { writeAccountData } from "../continuity/account-data";

async function write(next: Sidebar): Promise<void> {
  useRooms.getState().setSidebar(next);
  await writeAccountData(mx(), W4.SIDEBAR, next);
}

const current = () => useRooms.getState().sidebar;

export const sidebarActions = {
  togglePin: (roomId: string) => write(togglePin(current(), roomId)),
  pin: (roomId: string) => (current().pinned.includes(roomId) ? Promise.resolve() : write(togglePin(current(), roomId))),
  moveTo: (roomId: string, workspace: Workspace) => write(moveToWorkspace(current(), roomId, workspace)),
  /** A conversation you just started: into `workspace`, and Pinned too if `pin` (one save). */
  adopt: (roomId: string, workspace: Workspace, pin: boolean) => {
    const moved = moveToWorkspace(current(), roomId, workspace);
    return write(pin && !moved.pinned.includes(roomId) ? togglePin(moved, roomId) : moved);
  },
  archive: (roomId: string, archived = true) => write(setArchived(current(), roomId, archived)),
  mute: (roomId: string, muted = true) => write(setMuted(current(), roomId, muted)),
  /** Saves your profiles (order, names, emoji, colours). */
  setProfiles: (profiles: SidebarProfile[]) => write({ ...current(), profiles }),
  removeProfile: (profiles: SidebarProfile[], id: string) => write(removeProfile(current(), profiles, id)),
  /** A new folder in `profile`'s sidebar (with `roomId` in it); resolves with its id. */
  createFolder: async (name: string, profile: string, roomId?: string): Promise<string> => {
    const id = newFolderId();
    await write(createFolder(current(), { id, name, profile }, roomId));
    return id;
  },
  addToFolder: (roomId: string, folderId: string) => write(addToFolder(current(), roomId, folderId)),
  removeFromFolder: (roomId: string) => write(removeFromFolder(current(), roomId)),
  renameFolder: (id: string, name: string) => write(renameFolder(current(), id, name)),
  deleteFolder: (id: string) => write(deleteFolder(current(), id)),
  moveFolder: (id: string, by: -1 | 1) => write(moveFolder(current(), id, by)),
  pinFolder: (id: string, pinned: boolean) => write(setFolderPinned(current(), id, pinned)),
  sortFolder: (id: string, sort: "recent" | "manual") => write(setFolderSort(current(), id, sort)),
  /** A dragged conversation dropped in the sidebar (nothing to save if it didn't move). */
  dropRoom: (roomId: string, target: DropTarget, shown?: string[]) => {
    const next = dropRoom(current(), roomId, target, shown);
    return next === current() ? Promise.resolve() : write(next);
  },
  dropFolder: (id: string, target: DropTarget, shown?: string[]) => {
    const next = dropFolder(current(), id, target, shown);
    return next === current() ? Promise.resolve() : write(next);
  },
  /** A pinned website's place in Pinned (pinning the site itself is the caller's). */
  dropSite: (key: string, target: DropTarget, shown?: string[], recentKey?: string) => {
    const next = dropSite(current(), key, target, shown, recentKey);
    return next === current() ? Promise.resolve() : write(next);
  },
  /** A dragged app tab dropped in the sidebar. */
  dropApp: (key: string, target: DropTarget, shown?: string[]) => {
    const next = dropApp(current(), key, target, shown);
    return next === current() ? Promise.resolve() : write(next);
  },
  /** An agent's app as a sidebar tab (in Recent); nothing if it's one already. */
  addApp: (app: Omit<SidebarApp, "openedAt" | "lastActiveAt">) => {
    const next = addApp(current(), app, Date.now());
    return next === current() ? Promise.resolve() : write(next);
  },
  /** Closes app tabs ("app:<eventId>"): the apps stay in their conversations. */
  closeApps: (keys: string[]) => {
    const next = closeApps(current(), keys);
    return next === current() ? Promise.resolve() : write(next);
  },
  /** Your name for a sidebar tab (a room id, "app:<eventId>", a pinned website's "site:<url>"); null: its own again. */
  setTabName: (key: string, name: string | null) => {
    const next = setTabName(current(), key, name);
    return next === current() ? Promise.resolve() : write(next);
  },
  /** You opened an app tab (saved at most hourly: "Delete quiet apps" goes by it). */
  /** An app's tab follows its card's new title and icon. */
  refreshApp: (eventId: string, title: string, icon: string) => {
    const next = refreshApp(current(), eventId, title, icon);
    return next === current() ? Promise.resolve() : write(next);
  },
  touchApp: (eventId: string) => {
    const next = touchApp(current(), eventId, Date.now());
    return next === current() ? Promise.resolve() : write(next);
  },
  /** Recent by latest activity again (forgets the order you dragged it into). */
  sortRecent: () => write({ ...current(), recent: [] }),
  /** A conversation into Favorites, last (`shown`: this profile's favorites as shown). Websites: placeSite. */
  favorite: (roomId: string, shown: string[]) => write(addFavorite(current(), roomId, shown)),
  /** Out of Favorites, first in Pinned (a conversation, or a website: it stays pinned). */
  unfavorite: (key: string, shownPinned: string[]) => write(favoriteToPinned(current(), key, shownPinned)),
  /**
   * Recent's order from before recentAt (every conversation in it kept its place): from now on,
   * one with a new message goes back to the top. Engine: after the first live sync.
   */
  startRecentClock: () => {
    const s = current();
    return s.recent?.length && s.recentAt === undefined ? write({ ...s, recentAt: Date.now() }) : Promise.resolve();
  },
};

export async function markRead(roomId: string): Promise<void> {
  const client = mx();
  const room = client.getRoom(roomId);
  const last = room?.getLiveTimeline().getEvents().filter((e) => e.getId()?.startsWith("$")).pop();
  if (last) await client.sendReadReceipt(last);
}
