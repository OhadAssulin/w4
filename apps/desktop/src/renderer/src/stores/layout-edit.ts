// Editing a room's layout: a draft only you see until Done publishes it to the room.
import { singleChatLayout, type RoomLayout } from "@w4/events";
import { create } from "zustand";

interface LayoutEditState {
  /** Per room: the layout being edited (absent: not editing there). */
  drafts: Record<string, RoomLayout>;
  /** Per room: the room's layout version when you started (to notice someone else's change meanwhile). */
  bases: Record<string, number>;
  /** A divider is being dragged: website areas step aside (a native page would swallow the mouse). */
  dragging: boolean;
}

export const useLayoutEdit = create<LayoutEditState>(() => ({ drafts: {}, bases: {}, dragging: false }));

export function startEditing(roomId: string, from: RoomLayout | null): void {
  useLayoutEdit.setState((s) => ({ drafts: { ...s.drafts, [roomId]: from ?? singleChatLayout() }, bases: { ...s.bases, [roomId]: from?.rev ?? -1 } }));
}

export function updateDraft(roomId: string, fn: (l: RoomLayout) => RoomLayout): void {
  useLayoutEdit.setState((s) => {
    const d = s.drafts[roomId];
    return d ? { drafts: { ...s.drafts, [roomId]: fn(d) } } : s;
  });
}

export function stopEditing(roomId: string): void {
  useLayoutEdit.setState((s) => ({ drafts: Object.fromEntries(Object.entries(s.drafts).filter(([id]) => id !== roomId)) }));
}
