// The open tabs in this profile, for the phone's tab switcher and its button.
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { openTabs, type OpenTab } from "@/core/open-tabs";
import { buildSections } from "@/core/room-model";
import { sidebarLists } from "@/core/sidebar-lists";
import { lastUsed } from "@/core/tab-usage";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

export function useOpenTabs(): OpenTab[] {
  const { rooms, sidebar } = useRooms(useShallow((s) => ({ rooms: s.rooms, sidebar: s.sidebar })));
  const workspace = useUi((s) => s.workspace);
  const tabs = useOldWeb((s) => s.tabs);
  return useMemo(() => {
    const sections = buildSections(Object.values(rooms), sidebar, workspace);
    return openTabs(sidebarLists(sections, sidebar, tabs, workspace), sections.folders, lastUsed);
  }, [rooms, sidebar, tabs, workspace]);
}
