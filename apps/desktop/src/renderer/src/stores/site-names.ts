// Your names for this device's open websites that aren't pinned (tab id → name),
// kept on this device: a tab's id stays the same across restarts, its address
// doesn't. Pinned ones keep theirs in w4.sidebar `titles` (tab-names.ts).
import { create } from "zustand";
import { MAX_TAB_NAME } from "@/core/tab-names";

const KEY = "w4.siteNames";

function read(): Record<number, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<number, string>) : {};
  } catch {
    return {};
  }
}

interface SiteNames {
  byTab: Record<number, string>;
  /** Your name for a tab; empty or null: its page title again. */
  set: (id: number, name: string | null) => void;
  /** Forgets the names of tabs that are gone. */
  keepOnly: (ids: number[]) => void;
}

export const useSiteNames = create<SiteNames>((set, get) => {
  const save = (byTab: Record<number, string>) => {
    localStorage.setItem(KEY, JSON.stringify(byTab));
    set({ byTab });
  };
  return {
    byTab: typeof localStorage === "undefined" ? {} : read(),
    set: (id, name) => {
      const clean = (name ?? "").trim().slice(0, MAX_TAB_NAME);
      const rest = Object.fromEntries(Object.entries(get().byTab).filter(([k]) => Number(k) !== id));
      save(clean ? { ...rest, [id]: clean } : rest);
    },
    keepOnly: (ids) => {
      const open = new Set(ids);
      const byTab = get().byTab;
      if (Object.keys(byTab).every((id) => open.has(Number(id)))) return;
      save(Object.fromEntries(Object.entries(byTab).filter(([id]) => open.has(Number(id)))));
    },
  };
});
