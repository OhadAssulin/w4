// Full screen for websites: the window goes full screen and W4's own chrome
// (sidebar, header, address bar) steps aside, leaving the page.
import { useEffect } from "react";
import { useUi } from "@/stores/ui";
import { bridge } from "./config";

export function enterFullScreen(): void {
  useUi.getState().set({ immersive: true });
  bridge.window.setFullScreen(true);
}

export function exitFullScreen(): void {
  if (!useUi.getState().immersive) return;
  useUi.getState().set({ immersive: false });
  bridge.window.setFullScreen(false);
}

/** Keeps W4 in step with the window: leaving full screen (Esc, the green button) brings the chrome back. */
export function useFullScreenSync(): void {
  const view = useUi((s) => s.view.type);
  useEffect(() => bridge.window.onFullScreenChange((on) => !on && useUi.getState().set({ immersive: false })), []);
  useEffect(() => {
    if (view !== "oldweb") exitFullScreen();
  }, [view]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && useUi.getState().immersive) exitFullScreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
