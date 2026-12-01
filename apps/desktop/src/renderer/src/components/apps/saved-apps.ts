// Bookmarked apps ("Save to library"), kept per account on this device.
import { create } from "zustand";

export interface SavedApp {
  roomId: string;
  appEventId: string;
  title: string;
  icon: string;
}

const key = () => `w4.savedApps`;
const load = (): SavedApp[] => {
  try {
    return JSON.parse(localStorage.getItem(key()) ?? "[]") as SavedApp[];
  } catch {
    return [];
  }
};

interface SavedState {
  apps: SavedApp[];
  toggle: (app: SavedApp) => boolean;
}

export const useSavedApps = create<SavedState>((set, get) => ({
  apps: load(),
  toggle: (app) => {
    const exists = get().apps.some((a) => a.appEventId === app.appEventId);
    const apps = exists ? get().apps.filter((a) => a.appEventId !== app.appEventId) : [app, ...get().apps];
    localStorage.setItem(key(), JSON.stringify(apps));
    set({ apps });
    return !exists;
  },
}));
