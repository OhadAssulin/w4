// Your sidebar tabs and saved apps keep a copy of an app's title and icon (to
// show before its card loads). When its agent changes the app, they follow.
import { useEffect } from "react";
import { sidebarActions } from "@/core/matrix/sidebar";
import { findApp } from "@/core/sidebar-apps";
import type { AppItem } from "@/core/types";
import { useRooms } from "@/stores/rooms";
import { useSavedApps } from "./saved-apps";

export function useStoredCopies(apps: AppItem[]): void {
  useEffect(() => {
    const { sidebar } = useRooms.getState();
    const saved = useSavedApps.getState();
    for (const a of apps) {
      const tab = findApp(sidebar, a.id);
      if (tab && (tab.title !== a.card.title || tab.icon !== a.card.icon)) void sidebarActions.refreshApp(a.id, a.card.title, a.card.icon).catch(() => undefined);
      saved.refresh(a.id, a.card.title, a.card.icon);
    }
  }, [apps]);
}
