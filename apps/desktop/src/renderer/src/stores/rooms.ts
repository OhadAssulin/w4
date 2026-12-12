import type { Sidebar } from "@w4/events";
import { create } from "zustand";
import type { RoomSummary } from "@/core/types";

interface RoomsState {
  rooms: Record<string, RoomSummary>;
  sidebar: Sidebar;
  /** True once the first sync finished and the list is trustworthy. */
  loaded: boolean;
  /** True once the server's list is in: until then it can be this device's copy, a few minutes old. */
  live: boolean;
  setRooms: (rooms: Record<string, RoomSummary>) => void;
  setSidebar: (sidebar: Sidebar) => void;
  setLoaded: (loaded: boolean, live?: boolean) => void;
  reset: () => void;
}

const EMPTY: Sidebar = { pinned: [], workspaces: {}, archived: [], muted: [], folders: [] };

export const useRooms = create<RoomsState>((set) => ({
  rooms: {},
  sidebar: EMPTY,
  loaded: false,
  live: false,
  setRooms: (rooms) => set({ rooms }),
  setSidebar: (sidebar) => set({ sidebar }),
  setLoaded: (loaded, live) => set(live === undefined ? { loaded } : { loaded, live }),
  reset: () => set({ rooms: {}, sidebar: EMPTY, loaded: false, live: false }),
}));
