import { create } from "zustand";
import type { RoomTimeline } from "@/core/types";

interface TimelineState {
  byRoom: Record<string, RoomTimeline>;
  drafts: Record<string, string>;
  setTimeline: (roomId: string, timeline: RoomTimeline) => void;
  setDraft: (roomId: string, text: string) => void;
  reset: () => void;
}

const DRAFTS_KEY = "w4.drafts";

function loadDrafts(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

export const useTimeline = create<TimelineState>((set, get) => ({
  byRoom: {},
  drafts: loadDrafts(),
  setTimeline: (roomId, timeline) => set((s) => ({ byRoom: { ...s.byRoom, [roomId]: timeline } })),
  setDraft: (roomId, text) => {
    const drafts = { ...get().drafts };
    if (text) drafts[roomId] = text;
    else delete drafts[roomId];
    set({ drafts });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => localStorage.setItem(DRAFTS_KEY, JSON.stringify(get().drafts)), 300);
  },
  reset: () => set({ byRoom: {} }),
}));
