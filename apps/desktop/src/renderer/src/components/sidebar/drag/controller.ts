// Dragging in the sidebar, with the mouse (press and move) or a finger (press and
// hold, then move): the list scrolls near its edges, Escape cancels, and the drop
// is saved to w4.sidebar (so every device shows it).
import { sidebarActions } from "@/core/matrix/sidebar";
import { placeSite, useOldWeb } from "@/screens/oldweb/oldweb-store";
import type { DragItem, DropTarget } from "@/core/sidebar-drop";
import { IDLE, useSidebarDrag } from "@/stores/sidebar-drag";
import { runEdit } from "../folder-menus";
import { shownLists, shownRecentEverywhere } from "../shown-lists";
import { resolveDrop } from "./targets";

const EDGE = 44;
let scroller: HTMLElement | null = null;
let frame = 0;

function update(x: number, y: number): void {
  const { item } = useSidebarDrag.getState();
  if (!item) return;
  const r = resolveDrop(item, x, y);
  useSidebarDrag.setState({ x, y, target: r?.target ?? null, mark: r?.mark ?? null });
}

/** Near the top or bottom of the list, it scrolls (and what's under the pointer changes). */
function autoScroll(): void {
  const { item, x, y } = useSidebarDrag.getState();
  if (!item) return;
  if (scroller) {
    const r = scroller.getBoundingClientRect();
    const by = y < r.top + EDGE ? -Math.ceil((r.top + EDGE - y) / 4) : y > r.bottom - EDGE ? Math.ceil((y - r.bottom + EDGE) / 4) : 0;
    if (by) {
      const before = scroller.scrollTop;
      scroller.scrollTop += by;
      if (scroller.scrollTop !== before) update(x, y);
    }
  }
  frame = requestAnimationFrame(autoScroll);
}

function onKey(e: KeyboardEvent): void {
  if (e.key !== "Escape") return;
  e.stopPropagation();
  endDrag(false);
}

export function startDrag(item: DragItem, label: string, source: HTMLElement, x: number, y: number, touch: boolean): void {
  scroller = source.closest<HTMLElement>("[data-sidebar-scroll]");
  useSidebarDrag.setState({ ...IDLE, item, label, touch, x, y });
  document.documentElement.classList.add("w4-dragging");
  window.addEventListener("keydown", onKey, true);
  update(x, y);
  frame = requestAnimationFrame(autoScroll);
}

export const moveDrag = update;

/** The target as the sidebar shows it now (its keys, in order): where the drop's place is worked out from. */
function shownAt(target: DropTarget): string[] {
  if (target.kind === "folder-slot" || (target.kind === "recent" && !target.at)) return [];
  if (target.kind === "recent") return shownRecentEverywhere();
  const { sections, favorites, pinned } = shownLists();
  if (target.kind === "favorites") return favorites.map((e) => e.key);
  if (target.kind === "pinned") return pinned.map((e) => e.key);
  // A folder's conversations as shown now: where its own order starts.
  return [...sections.pinnedFolders, ...sections.folders].find((f) => f.folder.id === target.folderId)?.rooms.map((r) => r.roomId) ?? [];
}

function apply(item: DragItem, target: DropTarget): void {
  const shown = shownAt(target);
  if (item.kind === "folder") return runEdit(sidebarActions.dropFolder(item.folderId, target, shown));
  if (item.kind === "room") return runEdit(sidebarActions.dropRoom(item.roomId, target, shown));
  if (item.kind === "app") return runEdit(sidebarActions.dropApp(item.key, target, shown));
  const tab = useOldWeb.getState().tabs.find((t) => t.id === item.tabId);
  if (tab) runEdit(placeSite(tab, target, shown));
}

/** The click that ends a mouse drag isn't also a click on the row. */
function swallowClick(): void {
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 400);
}

export function endDrag(drop: boolean): void {
  const { item, target, touch } = useSidebarDrag.getState();
  if (!item) return;
  cancelAnimationFrame(frame);
  window.removeEventListener("keydown", onKey, true);
  document.documentElement.classList.remove("w4-dragging");
  useSidebarDrag.setState(IDLE);
  scroller = null;
  if (!touch) swallowClick();
  if (drop && target) apply(item, target);
}
