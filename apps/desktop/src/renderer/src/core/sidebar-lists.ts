// Favorites, Pinned and Recent as the sidebar shows them (conversations, websites
// and app tabs): drawn from here, and a
// drop places things among them (drag/controller), so it lands where you see it. Pure.
import type { Sidebar, SidebarApp } from "@w4/events";
import type { OldWebTab } from "../../../shared/ipc";
import { favoriteEntries, type FavoriteEntry } from "./favorites";
import { pinnedEntries, sitePinKey, type PinnedEntry } from "./pinned-order";
import { recentEntries, type RecentEntry } from "./recent-order";
import { appKey, appsIn } from "./sidebar-apps";
import type { Sections } from "./room-model";
import type { RoomSummary } from "./types";

export interface SidebarLists {
  /** Favorites, the icons above Pinned, in your order: conversations, pinned websites and app tabs mixed. */
  favorites: FavoriteEntry[];
  /** Pinned, in your order: conversations, websites, app tabs and folders mixed. */
  pinned: PinnedEntry[];
  /** Recent: conversations by their latest message, open websites and app tabs by when you opened them (or in your order). */
  recent: RecentEntry<RoomSummary, OldWebTab, SidebarApp>[];
}

export type ListsSidebar = Pick<Sidebar, "pinned" | "recent" | "recentAt" | "favorites" | "apps" | "profiles">;

/** `sections`: this profile's (buildSections); `tabs`: all of this device's websites. */
export function sidebarLists(sections: Sections, sidebar: ListsSidebar, tabs: OldWebTab[], workspace: string): SidebarLists {
  const here = tabs.filter((t) => t.workspace === workspace);
  const favorite = new Set(sidebar.favorites ?? []);
  const pinnedSites = here.filter((t) => t.pinned);
  const pinned = new Set(sidebar.pinned);
  const apps = appsIn(sidebar, workspace);
  const appsWhere = (where: "favorites" | "pinned" | "recent") =>
    apps.filter((a) => {
      const key = appKey(a.eventId);
      return where === "favorites" ? favorite.has(key) : where === "pinned" ? !favorite.has(key) && pinned.has(key) : !favorite.has(key) && !pinned.has(key);
    });
  return {
    favorites: favoriteEntries(sidebar.favorites, sections.favorites, pinnedSites.filter((t) => favorite.has(sitePinKey(t))), appsWhere("favorites")),
    pinned: pinnedEntries(sidebar.pinned, sections.pinned, pinnedSites.filter((t) => !favorite.has(sitePinKey(t))), sections.pinnedFolders, appsWhere("pinned")),
    recent: recentEntries(sections.recent, here.filter((t) => !t.pinned), sidebar.recent, sidebar.recentAt, appsWhere("recent")),
  };
}
