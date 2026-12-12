// Websites' own windows, and links in messages and agents' apps, shown as a popup
// over W4 (main/oldweb/popups.ts): the one showing, mirrored from the main process,
// and what its icons do. Subscribed once at module load, like the tabs (oldweb-store).
import { create } from "zustand";
import type { WebPopup } from "../../../shared/popups";
import { openSite, useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import { bridge } from "./config";
import { enterFullScreenAt } from "./fullscreen";

export const useWebPopup = create<{ popup: WebPopup | null }>(() => ({ popup: null }));

/**
 * A link in a message or an agent's app: in a popup first, over what you're doing (it can become a tab
 * from there). A tab where pages aren't native views (phones: no popups).
 */
export function openInPopup(url: string): void {
  const popups = bridge.popups;
  if (popups) popups.open(url, useUi.getState().workspace);
  else openSite(url);
}

/** Makes the popup a tab (the same page, nothing reloads) and goes there: in full screen, if asked. */
export function popupToTab(id: number, fullScreen: boolean): void {
  const popups = bridge.popups;
  if (!popups) return;
  popups.toTab(id);
  const go = () => {
    useOldWeb.getState().setDraft(false);
    useUi.getState().go({ type: "oldweb" });
  };
  if (fullScreen) enterFullScreenAt(go);
  else go();
}

export function closePopup(id: number): void {
  bridge.popups?.close(id);
}

function subscribe(): void {
  if (typeof window === "undefined" || !window.w4?.popups) return;
  window.w4.popups.onUpdate((popup) => useWebPopup.setState({ popup }));
}

subscribe();
