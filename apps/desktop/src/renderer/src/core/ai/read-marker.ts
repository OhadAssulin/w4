// Catch me up counts from where you'd read up to when you opened the conversation. Opening it moves your read
// receipt, so the marker is captured first (the engine calls captureReadMarker just before it sends a receipt,
// and the view does when a room opens) and kept until you leave. New messages are counted from it by reading
// the history (threads included), since the room's unread count stops at 99.

import { create } from "zustand";
import { mx } from "@/core/matrix/client";
import { collectHistory, HISTORY_CAP } from "./history";
import { useAi } from "./store";

export interface Visit {
  /** Your read receipt when the conversation opened (null: none yet). */
  marker: string | null;
  /** Messages from others since it; null while counting (or when Catch me up is off). */
  newCount: number | null;
  /** "Not now": hidden for this visit. */
  dismissed: boolean;
}

export const useReadMarkers = create<{ byRoom: Record<string, Visit> }>(() => ({ byRoom: {} }));

const setVisit = (roomId: string, patch: Partial<Visit>) =>
  useReadMarkers.setState((s) => {
    const prev = s.byRoom[roomId];
    return prev ? { byRoom: { ...s.byRoom, [roomId]: { ...prev, ...patch } } } : s;
  });

/** Messages from others after `marker` (read from the history, up to the cap). */
export async function countSince(roomId: string, marker: string): Promise<number> {
  const h = await collectHistory(roomId, { stopAt: marker, cap: HISTORY_CAP });
  const fresh = h.newCount === null ? h.messages : h.messages.slice(h.messages.length - h.newCount);
  return fresh.filter((m) => !m.mine).length;
}

/** The first call in a visit keeps the read marker as it was; later ones (more receipts) change nothing. */
export function captureReadMarker(roomId: string): void {
  if (useReadMarkers.getState().byRoom[roomId]) return;
  const room = mx().getRoom(roomId);
  if (!room) return;
  const marker = room.getEventReadUpTo(mx().getSafeUserId()) ?? null;
  useReadMarkers.setState((s) => ({ byRoom: { ...s.byRoom, [roomId]: { marker, newCount: null, dismissed: false } } }));
  if (marker && useAi.getState().can("catch-up")) {
    void countSince(roomId, marker)
      .then((newCount) => setVisit(roomId, { newCount }))
      .catch(() => undefined);
  }
}

/** You left the conversation: the next visit captures a new marker. */
export function forgetReadMarker(roomId: string): void {
  useReadMarkers.setState((s) => {
    if (!s.byRoom[roomId]) return s;
    const rest = { ...s.byRoom };
    delete rest[roomId];
    return { byRoom: rest };
  });
}

export function dismissCatchUp(roomId: string): void {
  setVisit(roomId, { dismissed: true });
}
