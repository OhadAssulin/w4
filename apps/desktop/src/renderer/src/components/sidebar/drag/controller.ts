// Dragging in the sidebar, with the mouse (press and move) or a finger (press and
// hold, then move): the list scrolls near its edges, Escape cancels, and the drop
// is saved to w4.sidebar (so every device shows it).
import { sidebarActions } from "@/core/matrix/sidebar";
import { bridge } from "@/core/config";
import { pinnedEntries } from "@/core/pinned-order";
import { recentKeys, tabRecentKey } from "@/core/recent-order";
import { buildSections } from "@/core/room-model";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import type { DragItem, DropTarget } from "@/core/sidebar-drop";
import { useRooms } from "@/stores/rooms";
import { IDLE, useSidebarDrag } from "@/stores/sidebar-drag";
import { useUi } from "@/stores/ui";
import { runEdit } from "../folder-menus";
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

/** Pinned as the sidebar shows it now: its keys, in order. */
function shownPinned(): string[] {
  const { rooms, sidebar } = useRooms.getState();
  const workspace = useUi.getState().workspace;
  const s = buildSections(Object.values(rooms), sidebar, workspace);
  const sites = useOldWeb.getState().tabs.filter((t) => t.workspace === workspace && t.pinned);
  return pinnedEntries(sidebar.pinned, s.pinned, sites, s.pinnedFolders).map((e) => e.key);
}

/** A folder's conversations as shown now: where its own order starts. */
function shownInFolder(folderId: string): string[] {
  const { rooms, sidebar } = useRooms.getState();
  const s = buildSections(Object.values(rooms), sidebar, useUi.getState().workspace);
  return [...s.pinnedFolders, ...s.folders].find((f) => f.folder.id === folderId)?.rooms.map((r) => r.roomId) ?? [];
}

/** Recent as the sidebar shows it now: its keys, in order. */
function shownRecent(): string[] {
  const { rooms, sidebar } = useRooms.getState();
  const workspace = useUi.getState().workspace;
  const s = buildSections(Object.values(rooms), sidebar, workspace);
  const tabs = useOldWeb.getState().tabs.filter((t) => t.workspace === workspace && !t.pinned);
  return recentKeys(s.recent, tabs, sidebar.recent);
}

function apply(item: DragItem, target: DropTarget): void {
  const shown =
    target.kind === "pinned" ? shownPinned() : target.kind === "folder" ? shownInFolder(target.folderId) : target.kind === "recent" && target.at ? shownRecent() : [];
  if (item.kind === "folder") return runEdit(sidebarActions.dropFolder(item.folderId, target, shown));
  if (item.kind === "room") return runEdit(sidebarActions.dropRoom(item.roomId, target, shown));
  // A website: its pin is on this device (and syncs as w4.sites); its place is in the pinned order.
  const tab = useOldWeb.getState().tabs.find((t) => t.id === item.tabId);
  if (tab && target.kind === "pinned" && !tab.pinned) bridge.oldWeb.setPinned(tab.id, true);
  if (tab && target.kind === "recent" && tab.pinned) bridge.oldWeb.setPinned(tab.id, false);
  runEdit(sidebarActions.dropSite(item.key, target, shown, tabRecentKey(item.tabId)));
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
