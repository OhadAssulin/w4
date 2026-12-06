// Old Web tab state mirrored from the main process. Subscribed once at module
// load so tabs opened from anywhere (links in chat, apps) are tracked.
import { create } from "zustand";
import type { OldWebTab } from "../../../../shared/ipc";
import { bridge } from "@/core/config";
import { sidebarActions } from "@/core/matrix/sidebar";
import { sitePinKey } from "@/core/pinned-order";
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

/** Shows a site from the sidebar (waking it if it was asleep). */
/** Pins a website (last in Pinned) or unpins it. Its pin is this device's; its place in Pinned syncs (w4.sidebar). */
export function setSitePinned(tab: OldWebTab, pinned: boolean): void {
  bridge.oldWeb.setPinned(tab.id, pinned);
  void sidebarActions.dropSite(sitePinKey(tab), pinned ? { kind: "pinned" } : { kind: "recent" }).catch(() => undefined);
}

export function showSite(id: number): void {
  bridge.oldWeb.activate(id);
  useOldWeb.getState().setDraft(false);
  useUi.getState().go({ type: "oldweb" });
}

/** A new tab: the ⌘T box (people, agents, conversations or websites). */
export function newTab(): void {
  useUi.getState().set({ launcherOpen: true, paletteOpen: false });
}

let subscribed = false;

function subscribe(): void {
  if (subscribed || typeof window === "undefined" || !window.w4) return;
  subscribed = true;
  bridge.oldWeb.onUpdate((next) => {
    const prev = useOldWeb.getState();
    // A new or different tab became active: leave the start page.
    const switched = next.activeId !== prev.activeId || next.tabs.length > prev.tabs.length;
    useOldWeb.setState({ tabs: next.tabs, activeId: next.activeId, draft: switched ? false : prev.draft, loaded: true });
  });
}

subscribe();
