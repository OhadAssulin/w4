// Dragging in the sidebar, with the mouse (press and move) or a finger (press and
// hold, then move): the list scrolls near its edges, Escape cancels, and the drop
// is saved to w4.sidebar (so every device shows it).
import { sidebarActions } from "@/core/matrix/sidebar";
import { buildSections } from "@/core/room-model";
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

function apply(item: DragItem, target: DropTarget): void {
  if (item.kind === "folder") return runEdit(sidebarActions.dropFolder(item.folderId, target));
  // The folder's conversations as shown now: where a folder's own order starts.
  let shown: string[] = [];
  if (target.kind === "folder") {
    const { rooms, sidebar } = useRooms.getState();
    const s = buildSections(Object.values(rooms), sidebar, useUi.getState().workspace);
    shown = [...s.pinnedFolders, ...s.folders].find((f) => f.folder.id === target.folderId)?.rooms.map((r) => r.roomId) ?? [];
  }
  runEdit(sidebarActions.dropRoom(item.roomId, target, shown));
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
