import type { Sidebar } from "@w4/events";
import { create } from "zustand";
import type { RoomSummary } from "@/core/types";

interface RoomsState {
  rooms: Record<string, RoomSummary>;
  sidebar: Sidebar;
  /** True once the first sync finished and the list is trustworthy. */
  loaded: boolean;
  setRooms: (rooms: Record<string, RoomSummary>) => void;
  setSidebar: (sidebar: Sidebar) => void;
  setLoaded: (loaded: boolean) => void;
  reset: () => void;
}

const EMPTY: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };

export const useRooms = create<RoomsState>((set) => ({
  rooms: {},
  sidebar: EMPTY,
  loaded: false,
  setRooms: (rooms) => set({ rooms }),
  setSidebar: (sidebar) => set({ sidebar }),
  setLoaded: (loaded) => set({ loaded }),
  reset: () => set({ rooms: {}, sidebar: EMPTY, loaded: false }),
}));

export function roomList(state: RoomsState): RoomSummary[] {
  return Object.values(state.rooms);
}
