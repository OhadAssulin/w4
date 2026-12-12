// Full screen for a website or a conversation: the window goes full screen and
// W4's own chrome (the sidebar; a website's header and address bar) steps aside.
import { useEffect, useRef } from "react";
import { useUi } from "@/stores/ui";
import { bridge } from "./config";

/** Which view is showing, as far as full screen goes (each conversation is its own). */
const viewKey = (s: ReturnType<typeof useUi.getState>) => (s.view.type === "room" ? `room:${s.view.roomId}` : s.view.type);

/** Where full screen was entered on the way to (enterFullScreenAt): arriving there doesn't leave it. */
let goingTo: string | null = null;

export function enterFullScreen(): void {
  useUi.getState().set({ immersive: true });
  bridge.window.setFullScreen(true);
}

/** Goes somewhere (`go`) and into full screen there (a popup made a tab in full screen). */
export function enterFullScreenAt(go: () => void): void {
  go();
  goingTo = viewKey(useUi.getState());
  enterFullScreen();
}

export function exitFullScreen(): void {
  if (!useUi.getState().immersive) return;
  useUi.getState().set({ immersive: false });
  bridge.window.setFullScreen(false);
}

/** Keeps W4 in step with the window: leaving full screen (Esc, the green button) brings the chrome back. */
export function useFullScreenSync(): void {
  // Going somewhere else (another conversation, a website from ⌘T…) leaves full screen.
  const view = useUi(viewKey);
  const first = useRef(view);
  useEffect(() => bridge.window.onFullScreenChange((on) => !on && useUi.getState().set({ immersive: false })), []);
  useEffect(() => {
    if (view !== first.current && view !== goingTo) exitFullScreen();
    goingTo = null;
    first.current = view;
  }, [view]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && useUi.getState().immersive) exitFullScreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
