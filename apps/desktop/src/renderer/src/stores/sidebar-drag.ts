// A conversation or folder being dragged in the sidebar: what, where the pointer
// is, and where it would land (with the line or box that shows it).
import { create } from "zustand";
import type { DragItem, DropTarget } from "@/core/sidebar-drop";

export type DropMark =
  | { kind: "line"; left: number; top: number; width: number }
  /** Between two favorites, side by side. */
  | { kind: "vline"; left: number; top: number; height: number }
  | { kind: "box"; left: number; top: number; width: number; height: number };

interface SidebarDrag {
  item: DragItem | null;
  label: string;
  /** A finger (the ghost goes above it) or the mouse. */
  touch: boolean;
  x: number;
  y: number;
  target: DropTarget | null;
  mark: DropMark | null;
}

export const IDLE: SidebarDrag = { item: null, label: "", touch: false, x: 0, y: 0, target: null, mark: null };

export const useSidebarDrag = create<SidebarDrag>(() => IDLE);

/** Is this conversation (or folder) the one being dragged? */
export const isDragged = (s: SidebarDrag, kind: DragItem["kind"], id: string | number) => {
  const item = s.item;
  if (!item || item.kind !== kind) return false;
  return (item.kind === "room" ? item.roomId : item.kind === "folder" ? item.folderId : item.kind === "app" ? item.key : item.tabId) === id;
};
