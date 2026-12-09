// Bookmarked apps ("Save to library"). Cached on this device; they follow you to
// your other devices through your account (core/continuity/synced-apps.ts).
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
  /** The library from your other devices (core/continuity). */
  replace: (apps: SavedApp[]) => void;
  /** A saved app's card changed: its stored title and icon follow (no change when they're the same). */
  refresh: (appEventId: string, title: string, icon: string) => void;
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
  replace: (apps) => {
    localStorage.setItem(key(), JSON.stringify(apps));
    set({ apps });
  },
  refresh: (appEventId, title, icon) => {
    const old = get().apps.find((a) => a.appEventId === appEventId);
    if (!old || (old.title === title && old.icon === icon)) return;
    get().replace(get().apps.map((a) => (a.appEventId === appEventId ? { ...a, title: title.slice(0, 120), icon } : a)));
  },
}));
