// Old Web tab state mirrored from the main process. Subscribed once at module
// load so tabs opened from anywhere (links in chat, apps) are tracked.
import { create } from "zustand";
import type { OldWebTab } from "../../../../shared/ipc";
import { bridge } from "@/core/config";
import { sidebarActions } from "@/core/matrix/sidebar";
import { sitePinKey } from "@/core/pinned-order";
import { tabRecentKey } from "@/core/recent-order";
import type { DropTarget } from "@/core/sidebar-drop";
import { useSiteNames } from "@/stores/site-names";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

interface OldWebState {
  tabs: OldWebTab[];
  activeId: number | null;
  /** The user pressed "+": show the start page instead of the active tab. */
  draft: boolean;
  /** The first state arrived from the main process (or the iPhone bridge). */
  loaded: boolean;
  setDraft: (draft: boolean) => void;
}

export const useOldWeb = create<OldWebState>((set) => ({
  tabs: [],
  activeId: null,
  draft: false,
  loaded: false,
  setDraft: (draft) => set({ draft }),
}));

export function activeTab(s: Pick<OldWebState, "tabs" | "activeId">): OldWebTab | undefined {
  return s.tabs.find((t) => t.id === s.activeId);
}

const workspace = () => useUi.getState().workspace;

/** Opens a website in a new tab (in the current workspace) and shows it. */
export function openSite(url: string): void {
  bridge.oldWeb.open(url, workspace());
  useUi.getState().go({ type: "oldweb" });
}

/** Navigates the open site, or opens one if the start page is showing. */
export function goTo(input: string): void {
  const text = input.trim();
  if (!text) return;
  const s = useOldWeb.getState();
  if (s.draft || !activeTab(s)) bridge.oldWeb.open(text, workspace());
  else bridge.oldWeb.navigate(text, workspace());
}

/**
 * A website into Favorites, Pinned or Recent (dropped next to `shown`'s keys, or from its menu:
 * last in Favorites or Pinned, or back to Recent). Its pin is this device's (and syncs as
 * w4.sites; a favorite is pinned too); its place syncs (w4.sidebar).
 */
export function placeSite(tab: OldWebTab, target: DropTarget, shown: string[] = []): Promise<void> {
  const pin = target.kind === "pinned" || target.kind === "favorites";
  const pinning = (pin || target.kind === "recent") && tab.pinned !== pin;
  if (pinning) bridge.oldWeb.setPinned(tab.id, pin);
  const placed = sidebarActions.dropSite(sitePinKey(tab), target, shown, tabRecentKey(tab.id));
  return pinning ? placed.then(() => carryName(tab, pin)) : placed;
}

/** Your name for a website goes with it: pinned, to your account (by its address); unpinned, back to this device. */
function carryName(tab: OldWebTab, pinned: boolean): Promise<void> {
  const key = sitePinKey(tab);
  const names = useSiteNames.getState();
  if (pinned) {
    const name = names.byTab[tab.id];
    if (!name) return Promise.resolve();
    names.set(tab.id, null);
    return sidebarActions.setTabName(key, name);
  }
  const name = useRooms.getState().sidebar.titles?.[key];
  if (!name) return Promise.resolve();
  names.set(tab.id, name);
  return sidebarActions.setTabName(key, null);
}

/** Pins a website (last in Pinned) or unpins it. */
export function setSitePinned(tab: OldWebTab, pinned: boolean): void {
  void placeSite(tab, pinned ? { kind: "pinned" } : { kind: "recent" }).catch(() => undefined);
}

/** Shows a site from the sidebar (waking it if it was asleep). */
export function showSite(id: number): void {
  bridge.oldWeb.activate(id);
  useOldWeb.getState().setDraft(false);
  useUi.getState().go({ type: "oldweb" });
}

/** A new tab: the ⌘T box (people, agents, conversations or websites). */
export function newTab(): void {
  useUi.getState().set({ launcherOpen: true, paletteOpen: false });
}

/** Same fields, same values (a tab's fields are all plain values). */
function sameTab(a: OldWebTab, b: OldWebTab): boolean {
  const keys = Object.keys(b) as (keyof OldWebTab)[];
  return keys.length === Object.keys(a).length && keys.every((k) => Object.is(a[k], b[k]));
}

/** The new list, keeping each tab that didn't change as the same object (so its memo'd sidebar row doesn't redraw). */
function reuseTabs(prev: OldWebTab[], next: OldWebTab[]): OldWebTab[] {
  const byId = new Map(prev.map((t) => [t.id, t]));
  return next.map((t) => {
    const old = byId.get(t.id);
    return old && sameTab(old, t) ? old : t;
  });
}

function subscribe(): void {
  if (typeof window === "undefined" || !window.w4) return;
  bridge.oldWeb.onUpdate((next) => {
    const prev = useOldWeb.getState();
    // A new or different tab became active: leave the start page.
    const switched = next.activeId !== prev.activeId || next.tabs.length > prev.tabs.length;
    useOldWeb.setState({ tabs: reuseTabs(prev.tabs, next.tabs), activeId: next.activeId, draft: switched ? false : prev.draft, loaded: true });
    // Names of tabs you've closed go too (not on the first update: tabs may still be coming back from disk).
    if (prev.loaded) useSiteNames.getState().keepOnly(next.tabs.map((t) => t.id));
  });
}

subscribe();
