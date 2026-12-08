// "Rename…" on a sidebar tab (a chat, a website, an app tab): your name for it,
// only you see it, in your sidebar. "Reset name" brings its own back.
import { Pencil, RotateCcw } from "lucide-react";
import type { SidebarApp } from "@w4/events";
import type { MenuItem } from "@/components/common/Menu";
import { NameModal } from "@/components/modals/NameModal";
import { hostOf } from "@/core/layout/layout-names";
import { sidebarActions } from "@/core/matrix/sidebar";
import { sitePinKey } from "@/core/pinned-order";
import { appKey } from "@/core/sidebar-apps";
import { MAX_TAB_NAME } from "@/core/tab-names";
import { useRooms } from "@/stores/rooms";
import { useSiteNames } from "@/stores/site-names";
import { useUi } from "@/stores/ui";
import type { OldWebTab } from "../../../../shared/ipc";
import { runEdit } from "./folder-menus";

/** Your name for a chat or an app tab (`key`), else `own`. */
export const useTabName = (key: string, own: string): string => useRooms((s) => s.sidebar.titles?.[key]) ?? own;

/** Your name for a website: a pinned one's from your account, an open one's from this device. */
export function useSiteName(tab: Pick<OldWebTab, "id" | "pinned" | "url" | "pinnedUrl" | "title">): string {
  const synced = useRooms((s) => (tab.pinned ? s.sidebar.titles?.[sitePinKey(tab)] : undefined));
  const local = useSiteNames((s) => (tab.pinned ? undefined : s.byTab[tab.id]));
  return synced ?? local ?? (tab.title || hostOf(tab.url));
}

export const useAppName = (app: Pick<SidebarApp, "eventId" | "title">): string => useTabName(appKey(app.eventId), app.title);

/** "Rename…", and "Reset name" once you've given it one. */
function items(open: () => void, renamed: boolean, reset: () => void): MenuItem[] {
  return [
    { label: "Rename…", icon: <Pencil size={15} />, onSelect: open },
    ...(renamed ? [{ label: "Reset name", icon: <RotateCcw size={15} />, onSelect: reset }] : []),
  ];
}

const ask = (modal: { key: string; siteId?: number; current: string; own: string }) => useUi.getState().set({ modal: { type: "rename-tab", ...modal } });

/** A chat's or an app tab's (`key`: a room id or "app:<eventId>"; `own`: its own name). */
export function renameTabItems(key: string, own: string): MenuItem[] {
  const mine = useRooms.getState().sidebar.titles?.[key];
  return items(() => ask({ key, current: mine ?? own, own }), Boolean(mine), () => runEdit(sidebarActions.setTabName(key, null)));
}

/** A website's. */
export function renameSiteItems(tab: OldWebTab): MenuItem[] {
  const key = sitePinKey(tab);
  const own = tab.title || hostOf(tab.url);
  const mine = tab.pinned ? useRooms.getState().sidebar.titles?.[key] : useSiteNames.getState().byTab[tab.id];
  const reset = () => (tab.pinned ? runEdit(sidebarActions.setTabName(key, null)) : useSiteNames.getState().set(tab.id, null));
  return items(() => ask({ key, siteId: tab.pinned ? undefined : tab.id, current: mine ?? own, own }), Boolean(mine), reset);
}

export function RenameTabModal({ tabKey, siteId, current, own, onClose }: { tabKey: string; siteId?: number; current: string; own: string; onClose: () => void }) {
  const save = async (name: string) => {
    // Its own name again: nothing of yours to keep.
    const next = name === own ? null : name;
    if (siteId !== undefined) useSiteNames.getState().set(siteId, next);
    else await sidebarActions.setTabName(tabKey, next);
    useUi.getState().toast(next ? `Renamed to ${next}` : "Its own name again");
  };
  return (
    <NameModal
      title="Rename tab"
      subtitle={<>Only you see this name, in your sidebar. Its own name: {own}</>}
      label="Tab name"
      initial={current}
      max={MAX_TAB_NAME}
      onSave={save}
      failure="Couldn't rename it. Try again."
      onClose={onClose}
    />
  );
}
