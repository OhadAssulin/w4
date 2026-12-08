// The sidebar's filter, beside the profile's name: everything, or only chats,
// apps or websites (in Favorites, Pinned, folders and Recent alike). Kept on
// this device, for each profile. Pure but for the store.
import { create } from "zustand";

export type SidebarFilter = "all" | "chats" | "apps" | "sites";
/** What a sidebar entry is: folders hold chats. */
export type EntryKind = "room" | "folder" | "site" | "app";

const KEY = "w4.sidebarFilter";

/** Does `filter` show an entry of this kind? */
export function shows(filter: SidebarFilter, kind: EntryKind): boolean {
  if (filter === "all") return true;
  if (filter === "chats") return kind === "room" || kind === "folder";
  return filter === "apps" ? kind === "app" : kind === "site";
}

function read(): Record<string, SidebarFilter> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, SidebarFilter>) : {};
  } catch {
    return {};
  }
}

export const useSidebarFilter = create<{ byProfile: Record<string, SidebarFilter>; set: (profile: string, filter: SidebarFilter) => void }>((set, get) => ({
  byProfile: typeof localStorage === "undefined" ? {} : read(),
  set: (profile, filter) => {
    const byProfile = { ...get().byProfile, [profile]: filter };
    localStorage.setItem(KEY, JSON.stringify(byProfile));
    set({ byProfile });
  },
}));

/** The filter in `profile`'s sidebar. */
export const useFilterIn = (profile: string): SidebarFilter => useSidebarFilter((s) => s.byProfile[profile] ?? "all");
