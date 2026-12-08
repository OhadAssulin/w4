// Where a dragged conversation, folder or website would land, from what's under
// the pointer. Rows and zones say what they are with data attributes:
//   [data-drop="room"][data-room][data-zone="pinned|folder|recent|archived"][data-folder]
//   [data-drop="site"][data-zone="pinned|recent"]   a website (and [data-drop="app"]: an app tab)
//   [data-drop="folder"][data-folder]     a folder's name (and its empty line)
//   [data-folder-group]                   a whole folder
//   [data-pin-key]                        anything in Pinned: its key in the pinned order
//   [data-recent-key]                     anything in Recent: its key in your Recent order
//   [data-drop="zone"][data-zone="favorites|pinned|folders|recent|archived"]
//   [data-fav-key]                        a favorite (a tile in the grid above Pinned): its key
import { isFavorite, MAX_FAVORITES } from "@/core/favorites";
import { folderOf } from "@/core/folders";
import { folderPinKey } from "@/core/pinned-order";
import { tabRecentKey } from "@/core/recent-order";
import type { DragItem, DropTarget } from "@/core/sidebar-drop";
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
const vline = (r: DOMRect, after: boolean): DropMark => ({ kind: "vline", left: after ? r.right + 3 : r.left - 3, top: r.top + 4, height: r.height - 8 });
const zoneEl = (name: string) => document.querySelector<HTMLElement>(`[data-drop="zone"][data-zone="${name}"]`);

type Tab = Extract<DragItem, { kind: "room" | "site" | "app" }>;

/** A dragged conversation's, website's or app tab's key in Favorites' order. */
const favKey = (item: Tab) => (item.kind === "room" ? item.roomId : item.key);

/**
 * Into Favorites: next to a tile (by its left and right halves), or at the end; nothing
 * once this profile has six, unless it's one of them (moving it).
 */
function toFavorites(item: Tab, under: Element, x: number): Resolved | null | undefined {
  const tile = under.closest<HTMLElement>("[data-fav-key]");
  const zone = tile ? null : under.closest<HTMLElement>('[data-drop="zone"][data-zone="favorites"]');
  if (!tile && !zone) return undefined;
  const key = favKey(item);
  const shown = document.querySelectorAll("[data-fav-key]").length;
  if (!isFavorite(useRooms.getState().sidebar, key) && shown >= MAX_FAVORITES) return null;
  if (!tile) return { target: { kind: "favorites" }, mark: box((zone as HTMLElement).getBoundingClientRect()) };
  const at = tile.dataset.favKey;
  if (!at || at === key) return null;
  const r = tile.getBoundingClientRect();
  const after = x > r.left + r.width / 2;
  return { target: { kind: "favorites", at, after }, mark: vline(r, after) };
}

/** The dragged thing's own key in Pinned's order, or in Recent's (a folder is never in Recent). */
function ownKey(item: DragItem, list: "pinned" | "recent"): string | null {
  if (item.kind === "room") return item.roomId;
  if (item.kind === "folder") return list === "pinned" ? folderPinKey(item.folderId) : null;
  if (item.kind === "app") return item.key;
  return list === "pinned" ? item.key : tabRecentKey(item.tabId);
}

/**
 * Next to something in Pinned or Recent (a pinned folder: by its name's halves; its line goes
 * round the whole folder). Recent keeps the order you set from then on.
 */
function nextTo(el: HTMLElement, item: DragItem, y: number, list: "pinned" | "recent"): Resolved | null {
  const at = list === "pinned" ? el.dataset.pinKey : el.dataset.recentKey;
  if (!at || at === ownKey(item, list)) return null;
  const ref = el.hasAttribute("data-folder-group") ? (el.querySelector<HTMLElement>('[data-drop="folder"]') ?? el) : el;
  const after = lowerHalf(ref.getBoundingClientRect(), y);
  return { target: { kind: list, at, after }, mark: line(el.getBoundingClientRect(), after) };
}

const endOfPinned = (zone: HTMLElement): Resolved => ({ target: { kind: "pinned" }, mark: box(zone.getBoundingClientRect()) });

/** Back to Recent, unless it's there already (then the drop does nothing). */
function toRecent(item: DragItem): Resolved | null {
  const zone = zoneEl("recent");
  if (!zone) return null;
  const { sidebar } = useRooms.getState();
  if (item.kind === "room") {
    const loose =
      !sidebar.pinned.includes(item.roomId) && !isFavorite(sidebar, item.roomId) && !folderOf(sidebar, item.roomId) && !sidebar.archived.includes(item.roomId);
    if (loose) return null;
  }
  if (item.kind === "site" && !useOldWeb.getState().tabs.find((t) => t.id === item.tabId)?.pinned) return null;
  if (item.kind === "app" && !sidebar.pinned.includes(item.key) && !isFavorite(sidebar, item.key)) return null;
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
    return zone === "pinned" || zone === "recent" ? nextTo(el, item, y, zone) : null;
  }
  if (drop === "folder" && folder) {
    // Its name (or empty line): into it, where its order puts it.
    const header = document.querySelector<HTMLElement>(`[data-drop="folder"][data-folder="${CSS.escape(folder)}"]`) ?? el;
    return { target: { kind: "folder", folderId: folder }, mark: box(header.getBoundingClientRect()) };
  }
  if (drop === "site" || drop === "app") return nextTo(el, item, y, zone === "pinned" ? "pinned" : "recent");
  if (zone === "pinned") return endOfPinned(el);
  return zone === "recent" ? toRecent(item) : null;
}

function forFolder(item: Extract<DragItem, { kind: "folder" }>, under: Element, y: number): Resolved | null {
  const pinnedEl = under.closest<HTMLElement>("[data-pin-key]");
  if (pinnedEl) return nextTo(pinnedEl, item, y, "pinned");
  const group = under.closest<HTMLElement>("[data-folder-group]");
  if (group) {
    if (group.dataset.folderGroup === item.folderId) return null;
    const header = group.querySelector<HTMLElement>('[data-drop="folder"]') ?? group;
    const after = lowerHalf(header.getBoundingClientRect(), y);
    return { target: { kind: "folder-slot", at: group.dataset.folderGroup, after }, mark: line(group.getBoundingClientRect(), after) };
  }
  const zone = under.closest<HTMLElement>('[data-drop="zone"]');
  // Favorites are conversations and websites only.
  if (!zone || zone.dataset.zone === "favorites") return null;
  return zone.dataset.zone === "pinned" ? endOfPinned(zone) : { target: { kind: "folder-slot" }, mark: box(zone.getBoundingClientRect()) };
}

/** A website or an app tab: in Pinned or Recent (not into folders: they hold conversations). */
function forSite(item: Extract<DragItem, { kind: "site" | "app" }>, under: Element, y: number): Resolved | null {
  const pinnedEl = under.closest<HTMLElement>("[data-pin-key]");
  if (pinnedEl) return nextTo(pinnedEl, item, y, "pinned");
  const recentEl = under.closest<HTMLElement>("[data-recent-key]");
  if (recentEl) return nextTo(recentEl, item, y, "recent");
  const zone = under.closest<HTMLElement>('[data-drop="zone"]');
  if (zone?.dataset.zone === "pinned") return endOfPinned(zone);
  return zone?.dataset.zone === "recent" ? toRecent(item) : null;
}

/** What dropping `item` at (x, y) would do, and how to show it; null: nothing. */
export function resolveDrop(item: DragItem, x: number, y: number): Resolved | null {
  const under = document.elementFromPoint(x, y);
  if (!under) return null;
  if (item.kind === "folder") return forFolder(item, under, y);
  const favorite = toFavorites(item, under, x);
  if (favorite !== undefined) return favorite;
  if (item.kind === "site" || item.kind === "app") return forSite(item, under, y);
  return forRoom(item, under, y);
}
