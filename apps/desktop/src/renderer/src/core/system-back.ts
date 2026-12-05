// The system's Back (Android's back gesture and button): one step back, the way
// W4's own back arrows go. Whatever is open on top closes first (dialogs, menus,
// the long-press sheet, the open box: all close on Escape, as on desktop), then a
// website goes back in its history, a thread or a full-screen app returns to its
// conversation, and any screen returns to the list. At the list there's nowhere
// to go: it returns false and the system takes over (Android puts W4 away).
import { exitFullScreen } from "@/core/fullscreen";
import { isPhone } from "@/hooks/usePhone";
import { closePerspective } from "@/screens/perspective/actions";
import { activeTab, useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import { bridge } from "./config";

const OVERLAYS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

function overlayOpen(): boolean {
  return [...document.querySelectorAll<HTMLElement>(OVERLAYS)].some((el) => el.getClientRects().length > 0);
}

/** Escape where you are: the focused field's own handler, then the window's. */
function pressEscape(): void {
  const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
}

export function systemBack(): boolean {
  const ui = useUi.getState();
  if (overlayOpen()) {
    pressEscape();
    return true;
  }
  if (ui.immersive) {
    exitFullScreen();
    return true;
  }
  if (ui.perspective) {
    if (ui.perspective.roomId) ui.set({ perspective: { ...ui.perspective, roomId: null } });
    else closePerspective();
    return true;
  }
  const view = ui.view;
  if (view.type === "room") {
    if (ui.openThread[view.roomId]) {
      ui.showThread(view.roomId, null);
      return true;
    }
    // On a phone an app (or a call) takes the screen; back is the conversation.
    const layout = ui.layoutByRoom[view.roomId];
    if (isPhone() && layout && layout !== "chat") {
      ui.setLayout(view.roomId, "chat");
      return true;
    }
  }
  if (view.type === "oldweb" && activeTab(useOldWeb.getState())?.canGoBack) {
    bridge.oldWeb.command("back");
    return true;
  }
  if (view.type !== "home") {
    ui.go({ type: "home" });
    return true;
  }
  return false;
}
