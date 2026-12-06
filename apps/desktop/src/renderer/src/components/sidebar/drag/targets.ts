// Where a dragged conversation, folder or website would land, from what's under
// the pointer. Rows and zones say what they are with data attributes:
//   [data-drop="room"][data-room][data-zone="pinned|folder|recent|archived"][data-folder]
//   [data-drop="site"][data-zone="pinned|recent"]
//   [data-drop="folder"][data-folder]     a folder's name (and its empty line)
//   [data-folder-group]                   a whole folder
//   [data-pin-key]                        anything in Pinned: its key in the pinned order
//   [data-recent-key]                     anything in Recent: its key in your Recent order
//   [data-drop="zone"][data-zone="pinned|folders|recent|archived"]
import { folderOf } from "@/core/folders";
import { folderPinKey } from "@/core/pinned-order";
import { tabRecentKey } from "@/core/recent-order";
import type { DragItem } from "@/core/sidebar-drop";
import type { DropTarget } from "@/core/sidebar-drop";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useRooms } from "@/stores/rooms";
import type { DropMark } from "@/stores/sidebar-drag";

export interface Resolved {
  target: DropTarget;
  mark: DropMark;
}

const line = (r: DOMRect, after: boolean): DropMark => ({ kind: "line", left: r.left + 6, width: r.width - 12, top: after ? r.bottom : r.top });
const box = (r: DOMRect): DropMark => ({ kind: "box", left: r.left, top: r.top, width: r.width, height: r.height });
const lowerHalf = (r: DOMRect, y: number) => y > r.top + r.height / 2;
const zoneEl = (name: string) => document.querySelector<HTMLElement>(`[data-drop="zone"][data-zone="${name}"]`);

const keyOf = (item: DragItem) => (item.kind === "room" ? item.roomId : item.kind === "folder" ? folderPinKey(item.folderId) : item.key);

/** Next to something in Pinned (a folder: by its name's halves; its line goes round the whole folder). */
function nextToPinned(el: HTMLElement, item: DragItem, y: number): Resolved | null {
  const at = el.dataset.pinKey;
  if (!at || at === keyOf(item)) return null;
  const ref = el.hasAttribute("data-folder-group") ? (el.querySelector<HTMLElement>('[data-drop="folder"]') ?? el) : el;
  const after = lowerHalf(ref.getBoundingClientRect(), y);
  return { target: { kind: "pinned", at, after }, mark: line(el.getBoundingClientRect(), after) };
}

const endOfPinned = (zone: HTMLElement): Resolved => ({ target: { kind: "pinned" }, mark: box(zone.getBoundingClientRect()) });

/** Next to something in Recent: Recent keeps the order you set from then on. */
function nextInRecent(el: HTMLElement, item: DragItem, y: number): Resolved | null {
  const at = el.dataset.recentKey;
  const own = item.kind === "room" ? item.roomId : item.kind === "site" ? tabRecentKey(item.tabId) : null;
  if (!at || at === own) return null;
  const r = el.getBoundingClientRect();
  const after = lowerHalf(r, y);
  return { target: { kind: "recent", at, after }, mark: line(r, after) };
}

/** Back to Recent, unless it's there already (then the drop does nothing). */
function toRecent(item: DragItem): Resolved | null {
  const zone = zoneEl("recent");
  if (!zone) return null;
  const { sidebar } = useRooms.getState();
  if (item.kind === "room") {
    const loose = !sidebar.pinned.includes(item.roomId) && !folderOf(sidebar, item.roomId) && !sidebar.archived.includes(item.roomId);
    if (loose) return null;
  }
  if (item.kind === "site" && !useOldWeb.getState().tabs.find((t) => t.id === item.tabId)?.pinned) return null;
  return { target: item.kind === "folder" ? { kind: "folder-slot" } : { kind: "recent" }, mark: box(zone.getBoundingClientRect()) };
}

function forRoom(item: Extract<DragItem, { kind: "room" }>, under: Element, y: number): Resolved | null {
  const el = under.closest<HTMLElement>("[data-drop]");
  if (!el) return null;
  const { drop, zone, room, folder } = el.dataset;
  if (drop === "room") {
    if (room === item.roomId) return null;
    if (zone === "folder" && folder) {
      const after = lowerHalf(el.getBoundingClientRect(), y);
      return { target: { kind: "folder", folderId: folder, at: room, after }, mark: line(el.getBoundingClientRect(), after) };
    }
    if (zone === "pinned") return nextToPinned(el, item, y);
    return zone === "recent" ? nextInRecent(el, item, y) : null;
  }
  if (drop === "folder" && folder) {
    // Its name (or empty line): into it, where its order puts it.
    const header = document.querySelector<HTMLElement>(`[data-drop="folder"][data-folder="${CSS.escape(folder)}"]`) ?? el;
    return { target: { kind: "folder", folderId: folder }, mark: box(header.getBoundingClientRect()) };
  }
  if (drop === "site") return zone === "pinned" ? nextToPinned(el, item, y) : nextInRecent(el, item, y);
  if (zone === "pinned") return endOfPinned(el);
  return zone === "recent" ? toRecent(item) : null;
}

function forFolder(item: Extract<DragItem, { kind: "folder" }>, under: Element, y: number): Resolved | null {
  const pinnedEl = under.closest<HTMLElement>("[data-pin-key]");
  if (pinnedEl) return nextToPinned(pinnedEl, item, y);
  const group = under.closest<HTMLElement>("[data-folder-group]");
  if (group) {
    if (group.dataset.folderGroup === item.folderId) return null;
    const header = group.querySelector<HTMLElement>('[data-drop="folder"]') ?? group;
    const after = lowerHalf(header.getBoundingClientRect(), y);
    return { target: { kind: "folder-slot", at: group.dataset.folderGroup, after }, mark: line(group.getBoundingClientRect(), after) };
  }
  const zone = under.closest<HTMLElement>('[data-drop="zone"]');
  if (!zone) return null;
  return zone.dataset.zone === "pinned" ? endOfPinned(zone) : { target: { kind: "folder-slot" }, mark: box(zone.getBoundingClientRect()) };
}

function forSite(item: Extract<DragItem, { kind: "site" }>, under: Element, y: number): Resolved | null {
  const pinnedEl = under.closest<HTMLElement>("[data-pin-key]");
  if (pinnedEl) return nextToPinned(pinnedEl, item, y);
  const recentEl = under.closest<HTMLElement>("[data-recent-key]");
  if (recentEl) return nextInRecent(recentEl, item, y);
  const zone = under.closest<HTMLElement>('[data-drop="zone"]');
  if (zone?.dataset.zone === "pinned") return endOfPinned(zone);
  return zone?.dataset.zone === "recent" ? toRecent(item) : null;
}

/** What dropping `item` at (x, y) would do, and how to show it; null: nothing. */
export function resolveDrop(item: DragItem, x: number, y: number): Resolved | null {
  const under = document.elementFromPoint(x, y);
  if (!under) return null;
  if (item.kind === "folder") return forFolder(item, under, y);
  if (item.kind === "site") return forSite(item, under, y);
  return forRoom(item, under, y);
}
