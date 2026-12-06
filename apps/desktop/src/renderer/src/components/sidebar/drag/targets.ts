// Where a dragged conversation or folder would land, from what's under the pointer.
// Rows and zones say what they are with data attributes:
//   [data-drop="room"][data-room][data-zone="pinned|folder|recent|archived"][data-folder]
//   [data-drop="folder"][data-folder]   a folder's name (and its empty line)
//   [data-folder-group][data-pinned]    a whole folder
//   [data-drop="zone"][data-zone="pinned|folders|recent|archived"]
import { folderOf } from "@/core/folders";
import type { DragItem, DropTarget } from "@/core/sidebar-drop";
import { useRooms } from "@/stores/rooms";
import type { DropMark } from "@/stores/sidebar-drag";

export interface Resolved {
  target: DropTarget;
  mark: DropMark;
}

const line = (r: DOMRect, after: boolean): DropMark => ({ kind: "line", left: r.left + 6, width: r.width - 12, top: after ? r.bottom : r.top });
const box = (r: DOMRect): DropMark => ({ kind: "box", left: r.left, top: r.top, width: r.width, height: r.height });
const lowerHalf = (r: DOMRect, y: number) => y > r.top + r.height / 2;

function zoneEl(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-drop="zone"][data-zone="${name}"]`);
}

/** Back to Recent, unless it's there already (then the drop does nothing). */
function toRecent(roomId: string): Resolved | null {
  const { sidebar } = useRooms.getState();
  const loose = !sidebar.pinned.includes(roomId) && !folderOf(sidebar, roomId) && !sidebar.archived.includes(roomId);
  const zone = zoneEl("recent");
  return loose || !zone ? null : { target: { kind: "recent" }, mark: box(zone.getBoundingClientRect()) };
}

function forRoom(roomId: string, el: HTMLElement, y: number): Resolved | null {
  const r = el.getBoundingClientRect();
  const { drop, zone, room, folder } = el.dataset;
  if (drop === "room") {
    if (room === roomId) return null;
    const after = lowerHalf(r, y);
    if (zone === "pinned") return { target: { kind: "pinned", at: room, after }, mark: line(r, after) };
    if (zone === "folder" && folder) return { target: { kind: "folder", folderId: folder, at: room, after }, mark: line(r, after) };
    return zone === "recent" ? toRecent(roomId) : null;
  }
  if (drop === "folder" && folder) {
    // Its name: into it, in the place its order gives it.
    const header = document.querySelector<HTMLElement>(`[data-drop="folder"][data-folder="${CSS.escape(folder)}"]`) ?? el;
    return { target: { kind: "folder", folderId: folder }, mark: box(header.getBoundingClientRect()) };
  }
  if (zone === "pinned") return useRooms.getState().sidebar.pinned.includes(roomId) ? null : { target: { kind: "pinned" }, mark: box(r) };
  return zone === "recent" ? toRecent(roomId) : null;
}

function forFolder(folderId: string, under: Element, y: number): Resolved | null {
  const group = under.closest<HTMLElement>("[data-folder-group]");
  if (group) {
    if (group.dataset.folderGroup === folderId) return null;
    const header = group.querySelector<HTMLElement>('[data-drop="folder"]') ?? group;
    const after = lowerHalf(header.getBoundingClientRect(), y);
    const at = group.dataset.folderGroup;
    return { target: { kind: "folder-slot", pinned: group.dataset.pinned !== undefined, at, after }, mark: line(group.getBoundingClientRect(), after) };
  }
  const zone = under.closest<HTMLElement>('[data-drop="zone"]');
  if (!zone) return null;
  return { target: { kind: "folder-slot", pinned: zone.dataset.zone === "pinned" }, mark: box(zone.getBoundingClientRect()) };
}

/** What dropping `item` at (x, y) would do, and how to show it; null: nothing. */
export function resolveDrop(item: DragItem, x: number, y: number): Resolved | null {
  const under = document.elementFromPoint(x, y);
  if (!under) return null;
  if (item.kind === "folder") return forFolder(item.folderId, under, y);
  const el = under.closest<HTMLElement>("[data-drop]");
  return el ? forRoom(item.roomId, el, y) : null;
}
