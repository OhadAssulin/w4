// An app tab's actions (an agent's app in the sidebar): add it from its card,
// open it on its own, pin it, make it a favorite, go to its conversation, close
// it. The app itself stays in its conversation.
import type { SidebarApp } from "@w4/events";
import { MessageCircle, PanelLeft, PanelLeftClose, Pin, PinOff, Star, StarOff, X } from "lucide-react";
import type { MenuItem } from "@/components/common/Menu";
import { MAX_FAVORITES } from "@/core/favorites";
import { sidebarActions } from "@/core/matrix/sidebar";
import { appKey, findApp } from "@/core/sidebar-apps";
import type { AppItem } from "@/core/types";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { runEdit } from "./folder-menus";
import { shownLists } from "./shown-lists";
import { renameTabItems } from "./tab-names";

/** Is this app (its card's event id) a sidebar tab? */
export const useInSidebar = (eventId: string): boolean => useRooms((s) => Boolean(findApp(s.sidebar, eventId)));

/** "Add to sidebar" (in Recent, in its conversation's profile), or "Remove from sidebar". */
export function toggleAppTab(roomId: string, item: Pick<AppItem, "id" | "card">): void {
  const { sidebar, rooms } = useRooms.getState();
  if (findApp(sidebar, item.id)) return runEdit(sidebarActions.closeApps([appKey(item.id)]), "Removed from the sidebar");
  const profile = rooms[roomId]?.workspace ?? useUi.getState().workspace;
  runEdit(sidebarActions.addApp({ roomId, eventId: item.id, title: item.card.title, icon: item.card.icon, profile }), "Added to the sidebar");
}

/** The card's and the side panel's menu item for it. */
export function appTabItem(roomId: string, item: Pick<AppItem, "id" | "card">, inSidebar: boolean): MenuItem {
  return {
    label: inSidebar ? "Remove from sidebar" : "Add to sidebar",
    icon: inSidebar ? <PanelLeftClose size={15} /> : <PanelLeft size={15} />,
    onSelect: () => toggleAppTab(roomId, item),
  };
}

/** Shows the app on its own (and notes that you used it). */
export function openAppTab(app: Pick<SidebarApp, "roomId" | "eventId">): void {
  useUi.getState().go({ type: "app", roomId: app.roomId, eventId: app.eventId });
  void sidebarActions.touchApp(app.eventId).catch(() => undefined);
}

/** Closes the tab (and leaves its view, if it's showing). */
export function closeAppTab(app: Pick<SidebarApp, "roomId" | "eventId">): void {
  const ui = useUi.getState();
  if (ui.view.type === "app" && ui.view.eventId === app.eventId) ui.go({ type: "room", roomId: app.roomId });
  runEdit(sidebarActions.closeApps([appKey(app.eventId)]));
}

export function appTabMenu(app: SidebarApp): MenuItem[] {
  const key = appKey(app.eventId);
  const { sidebar } = useRooms.getState();
  const pinned = sidebar.pinned.includes(key);
  const favorite = (sidebar.favorites ?? []).includes(key);
  const lists = () => shownLists();
  const toFavorites = () => {
    const keys = lists().favorites.map((e) => e.key);
    if (keys.length >= MAX_FAVORITES) return useUi.getState().toast(`Favorites are full: ${MAX_FAVORITES} at most. Remove one first.`);
    runEdit(sidebarActions.dropApp(key, { kind: "favorites" }, keys));
  };
  return [
    favorite
      ? { label: "Remove from favorites", icon: <StarOff size={15} />, onSelect: () => runEdit(sidebarActions.unfavorite(key, lists().pinned.map((e) => e.key))) }
      : {
          label: pinned ? "Unpin" : "Pin to top",
          icon: pinned ? <PinOff size={15} /> : <Pin size={15} />,
          onSelect: () => runEdit(sidebarActions.dropApp(key, pinned ? { kind: "recent" } : { kind: "pinned" }, lists().pinned.map((e) => e.key))),
        },
    ...(favorite ? [] : [{ label: "Add to favorites", icon: <Star size={15} />, onSelect: toFavorites }]),
    ...renameTabItems(key, app.title),
    { label: "Open its conversation", icon: <MessageCircle size={15} />, divider: true, onSelect: () => useUi.getState().go({ type: "room", roomId: app.roomId }) },
    { label: "Close tab", icon: <X size={15} />, divider: true, onSelect: () => closeAppTab(app) },
  ];
}
