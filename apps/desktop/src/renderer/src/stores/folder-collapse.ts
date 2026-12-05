// Which sidebar folders you closed, kept on this device (the folders themselves sync).
import { create } from "zustand";

const KEY = "w4.collapsedFolders";

function load(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface FolderCollapse {
  collapsed: string[];
  toggle: (id: string) => void;
}

export const useFolderCollapse = create<FolderCollapse>((set, get) => ({
  collapsed: load(),
  toggle: (id) => {
    const now = get().collapsed;
    const collapsed = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    localStorage.setItem(KEY, JSON.stringify(collapsed));
    set({ collapsed });
  },
}));
