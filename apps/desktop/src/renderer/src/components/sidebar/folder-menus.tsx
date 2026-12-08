// Menus for sidebar folders: a conversation's "Add to folder" (an existing
// folder or a new one), and a folder's own options.
import type { SidebarFolder, SidebarProfile } from "@w4/events";
import { ArrowDown, ArrowUp, Check, Clock, Folder, FolderInput, FolderMinus, FolderPlus, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import type { MenuItem } from "@/components/common/Menu";
import { ProfileIcon } from "@/components/profiles/ProfileIcon";
import { markRead, sidebarActions } from "@/core/matrix/sidebar";
import { canSetState } from "@/core/matrix/rooms-admin";
import { folderPinKey } from "@/core/pinned-order";
import { currentProfiles } from "@/core/profiles";
import { isGroupKind } from "@/core/room-model";
import type { RoomSummary } from "@/core/types";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { shownLists } from "./shown-lists";

/** Runs an edit; a toast says it's done (or that it failed). */
export function runEdit(p: Promise<unknown>, done?: string): void {
  const toast = useUi.getState().toast;
  void p.then(() => done && toast(done)).catch(() => toast("That didn't work. Try again.", "error"));
}

/** "Move to <profile>" for each of your other profiles (a conversation's or a website's menu). */
export function moveToProfileItems(workspace: string, onMove: (profile: SidebarProfile) => void): MenuItem[] {
  return currentProfiles()
    .filter((p) => p.id !== workspace)
    .map((p, i) => ({
      label: `Move to ${p.name}`,
      icon: <ProfileIcon profile={p} className="w-[15px] text-center text-[13px] leading-none" />,
      divider: i === 0,
      onSelect: () => onMove(p),
    }));
}

const newFolder = (room: RoomSummary) => useUi.getState().set({ modal: { type: "folder", roomId: room.roomId } });

/** In a conversation's menu: put it in a folder (the picker, or straight to a new one), or take it out. */
export function roomFolderItems(room: RoomSummary, folders: SidebarFolder[], current: SidebarFolder | undefined, openPicker: () => void): MenuItem[] {
  const others = folders.filter((f) => f.id !== current?.id);
  return [
    {
      label: current ? "Move to another folder" : "Add to folder",
      icon: current ? <FolderInput size={15} /> : <FolderPlus size={15} />,
      divider: true,
      onSelect: () => (others.length ? openPicker() : newFolder(room)),
    },
    ...(current
      ? [{ label: `Remove from ${current.name}`, icon: <FolderMinus size={15} />, onSelect: () => runEdit(sidebarActions.removeFromFolder(room.roomId), `Removed from ${current.name}`) }]
      : []),
  ];
}

/** The folder picker: this profile's folders, then a new one. */
export function folderPickerItems(room: RoomSummary, folders: SidebarFolder[], current: SidebarFolder | undefined): MenuItem[] {
  return [
    ...folders.map((f) => ({
      label: f.name,
      icon: <Folder size={15} />,
      checked: f.id === current?.id,
      onSelect: () => f.id !== current?.id && runEdit(sidebarActions.addToFolder(room.roomId, f.id), `Added to ${f.name}`),
    })),
    { label: "New folder…", icon: <FolderPlus size={15} />, divider: folders.length > 0, onSelect: () => newFolder(room) },
  ];
}

/** A pinned folder's "Move up/down": next to what's above or below it in Pinned (as it shows now). */
function movePinned(folderId: string, by: -1 | 1): void {
  const keys = shownLists().pinned.map((e) => e.key);
  const i = keys.indexOf(folderPinKey(folderId));
  const other = i < 0 ? undefined : keys[i + by];
  if (other) runEdit(sidebarActions.dropFolder(folderId, { kind: "pinned", at: other, after: by > 0 }, keys));
}

/** A folder's own menu (its ⋯, right-click, or press and hold on a phone). In Pinned, it moves among everything pinned. */
export function folderItems(folder: SidebarFolder, rooms: RoomSummary[], at: { first: boolean; last: boolean }, pinned: boolean): MenuItem[] {
  const unread = rooms.filter((r) => r.unread > 0);
  const move = (by: -1 | 1) => (pinned ? movePinned(folder.id, by) : runEdit(sidebarActions.moveFolder(folder.id, by)));
  return [
    {
      label: pinned ? "Unpin" : "Pin to top",
      icon: pinned ? <PinOff size={15} /> : <Pin size={15} />,
      onSelect: () => runEdit(sidebarActions.pinFolder(folder.id, !pinned)),
    },
    { label: "Rename folder…", icon: <Pencil size={15} />, onSelect: () => useUi.getState().set({ modal: { type: "folder", id: folder.id } }) },
    ...(at.first ? [] : [{ label: "Move up", icon: <ArrowUp size={15} />, onSelect: () => move(-1) }]),
    ...(at.last ? [] : [{ label: "Move down", icon: <ArrowDown size={15} />, onSelect: () => move(1) }]),
    // Dragging its conversations into an order keeps that order; this goes back to the latest activity first.
    ...(folder.sort === "manual"
      ? [{ label: "Sort by recent activity", icon: <Clock size={15} />, onSelect: () => runEdit(sidebarActions.sortFolder(folder.id, "recent")) }]
      : []),
    ...(unread.length
      ? [{ label: "Mark all as read", icon: <Check size={15} />, divider: true, onSelect: () => runEdit(Promise.all(unread.map((r) => markRead(r.roomId)))) }]
      : []),
    {
      label: "Delete folder…",
      icon: <Trash2 size={15} />,
      danger: true,
      divider: true,
      // Asks whether its conversations go back to Recent or are deleted too.
      onSelect: () => useUi.getState().set({ modal: { type: "delete-folder", id: folder.id } }),
    },
  ];
}

/** On a row in Recent once you've dragged Recent into an order: back to latest activity first. */
export function recentSortItems(zone: string): MenuItem[] {
  if (zone !== "recent" || !useRooms.getState().sidebar.recent?.length) return [];
  return [{ label: "Sort Recent by activity", icon: <Clock size={15} />, divider: true, onSelect: () => runEdit(sidebarActions.sortRecent()) }];
}

/**
 * "Rename…" on a group conversation you may rename, for everyone in it (one-to-one chats go
 * by the person or agent); the sidebar's says "Rename for everyone…" beside your own "Rename…".
 */
export function renameItems(room: RoomSummary, label = "Rename…"): MenuItem[] {
  if (!isGroupKind(room.kind) || room.membership !== "join" || !canSetState(room.roomId, "m.room.name")) return [];
  return [{ label, icon: <Pencil size={15} />, onSelect: () => useUi.getState().set({ modal: { type: "rename-room", roomId: room.roomId } }) }];
}
