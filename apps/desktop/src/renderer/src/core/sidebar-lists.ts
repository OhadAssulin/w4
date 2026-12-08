// Favorites, Pinned and Recent as the sidebar shows them: drawn from here, and a
// drop places things among them (drag/controller), so it lands where you see it. Pure.
import type { Sidebar } from "@w4/events";
import type { OldWebTab } from "../../../shared/ipc";
import { favoriteEntries, type FavoriteEntry } from "./favorites";
import { pinnedEntries, sitePinKey, type PinnedEntry } from "./pinned-order";
import { recentEntries, type RecentEntry } from "./recent-order";
import type { Sections } from "./room-model";
import type { RoomSummary } from "./types";

export interface SidebarLists {
  /** Favorites, the icons above Pinned, in your order: conversations and pinned websites mixed. */
  favorites: FavoriteEntry[];
  /** Pinned, in your order: conversations, websites and folders mixed. */
  pinned: PinnedEntry[];
  /** Recent: conversations by their latest message and open websites by when you opened them (or in your order). */
  recent: RecentEntry<RoomSummary, OldWebTab>[];
}

export type ListsSidebar = Pick<Sidebar, "pinned" | "recent" | "recentAt" | "favorites">;

/** `sections`: this profile's (buildSections); `tabs`: all of this device's websites. */
export function sidebarLists(sections: Sections, sidebar: ListsSidebar, tabs: OldWebTab[], workspace: string): SidebarLists {
  const here = tabs.filter((t) => t.workspace === workspace);
  const favorite = new Set(sidebar.favorites ?? []);
  const pinnedSites = here.filter((t) => t.pinned);
  return {
    favorites: favoriteEntries(sidebar.favorites, sections.favorites, pinnedSites.filter((t) => favorite.has(sitePinKey(t)))),
    pinned: pinnedEntries(sidebar.pinned, sections.pinned, pinnedSites.filter((t) => !favorite.has(sitePinKey(t))), sections.pinnedFolders),
    recent: recentEntries(sections.recent, here.filter((t) => !t.pinned), sidebar.recent, sidebar.recentAt),
  };
}
