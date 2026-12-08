// Favorites from a menu: "Add to favorites" on a row, and a tile's own menu
// (Remove from favorites puts it first in Pinned). Six at most in a profile.
import { BellOff, Bell, Check, Link, LogOut, RotateCcw, RotateCw, Star, StarOff, X } from "lucide-react";
import type { MenuItem } from "@/components/common/Menu";
import { bridge } from "@/core/config";
import { MAX_FAVORITES } from "@/core/favorites";
import { leave } from "@/core/matrix/rooms-admin";
import { markRead, sidebarActions } from "@/core/matrix/sidebar";
import { sitePinKey } from "@/core/pinned-order";
import { isOneToOne } from "@/core/room-model";
import type { RoomSummary } from "@/core/types";
import { placeSite, showSite } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import type { OldWebTab } from "../../../../shared/ipc";
import { runEdit } from "./folder-menus";
import { shownLists } from "./shown-lists";
import { renameSiteItems, renameTabItems } from "./tab-names";

const FULL = `Favorites are full: ${MAX_FAVORITES} at most. Remove one first.`;

/** This profile's favorites as shown, or null (and a toast) when there's no room for `key`. */
function roomFor(key: string): string[] | null {
  const keys = shownLists().favorites.map((e) => e.key);
  if (!keys.includes(key) && keys.length >= MAX_FAVORITES) {
    useUi.getState().toast(FULL);
    return null;
  }
  return keys;
}

const unfavorite = (key: string) => runEdit(sidebarActions.unfavorite(key, shownLists().pinned.map((e) => e.key)));

/** "Add to favorites" on a conversation's row. */
export function favoriteRoomItem(room: RoomSummary): MenuItem[] {
  if (room.membership !== "join") return [];
  return [
    {
      label: "Add to favorites",
      icon: <Star size={15} />,
      onSelect: () => {
        const shown = roomFor(room.roomId);
        if (shown) runEdit(sidebarActions.favorite(room.roomId, shown));
      },
    },
  ];
}

/** "Add to favorites" on a website's row (it's pinned too). */
export function favoriteSiteItem(tab: OldWebTab): MenuItem {
  return {
    label: "Add to favorites",
    icon: <Star size={15} />,
    onSelect: () => {
      const shown = roomFor(sitePinKey(tab));
      if (shown) runEdit(placeSite(tab, { kind: "favorites" }, shown));
    },
  };
}

/** A favorite conversation's menu. */
export function favoriteRoomMenu(room: RoomSummary): MenuItem[] {
  return [
    { label: "Remove from favorites", icon: <StarOff size={15} />, onSelect: () => unfavorite(room.roomId) },
    ...renameTabItems(room.roomId, room.name),
    { label: "Mark as read", icon: <Check size={15} />, divider: true, onSelect: () => runEdit(markRead(room.roomId)) },
    {
      label: room.muted ? "Unmute notifications" : "Mute notifications",
      icon: room.muted ? <Bell size={15} /> : <BellOff size={15} />,
      onSelect: () => runEdit(sidebarActions.mute(room.roomId, !room.muted), room.muted ? "Notifications on" : "Muted"),
    },
    {
      label: isOneToOne(room.kind) ? "Leave chat" : "Leave conversation",
      icon: <LogOut size={15} />,
      danger: true,
      divider: true,
      onSelect: () => {
        if (!confirm(`Leave “${room.name}”? You'll stop receiving its messages.`)) return;
        useUi.getState().go({ type: "home" });
        runEdit(leave(room.roomId));
      },
    },
  ];
}

/** A favorite website's menu. */
export function favoriteSiteMenu(tab: OldWebTab): MenuItem[] {
  const ui = useUi.getState();
  const away = tab.pinnedUrl !== null && tab.pinnedUrl !== tab.url;
  return [
    { label: "Reload", icon: <RotateCw size={15} />, onSelect: () => bridge.oldWeb.reload(tab.id) },
    { label: "Remove from favorites", icon: <StarOff size={15} />, divider: true, onSelect: () => unfavorite(sitePinKey(tab)) },
    ...renameSiteItems(tab),
    ...(away ? [{ label: "Back to favorite page", icon: <RotateCcw size={15} />, onSelect: () => (bridge.oldWeb.resetToPinned(tab.id), showSite(tab.id)) }] : []),
    {
      label: "Copy link",
      icon: <Link size={15} />,
      divider: true,
      onSelect: () => void navigator.clipboard.writeText(tab.url).then(() => ui.toast("Link copied")),
    },
    { label: "Close (stays a favorite)", icon: <X size={15} />, divider: true, onSelect: () => bridge.oldWeb.close(tab.id) },
  ];
}
