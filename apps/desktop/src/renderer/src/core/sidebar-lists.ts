// Pinned and Recent as the sidebar shows them: drawn from here, and a drop places
// things among them (drag/controller), so it lands where you see it. Pure.
import type { Sidebar } from "@w4/events";
import type { OldWebTab } from "../../../shared/ipc";
import { pinnedEntries, type PinnedEntry } from "./pinned-order";
import { recentEntries, type RecentEntry } from "./recent-order";
import type { Sections } from "./room-model";
import type { RoomSummary } from "./types";

export interface SidebarLists {
  /** Pinned, in your order: conversations, websites and folders mixed. */
  pinned: PinnedEntry[];
  /** Recent: conversations by their latest message and open websites by when you opened them (or in your order). */
  recent: RecentEntry<RoomSummary, OldWebTab>[];
}

/** `sections`: this profile's (buildSections); `tabs`: all of this device's websites. */
export function sidebarLists(sections: Sections, sidebar: Pick<Sidebar, "pinned" | "recent">, tabs: OldWebTab[], workspace: string): SidebarLists {
  const here = tabs.filter((t) => t.workspace === workspace);
  return {
    pinned: pinnedEntries(sidebar.pinned, sections.pinned, here.filter((t) => t.pinned), sections.pinnedFolders),
    recent: recentEntries(sections.recent, here.filter((t) => !t.pinned), sidebar.recent),
  };
}
