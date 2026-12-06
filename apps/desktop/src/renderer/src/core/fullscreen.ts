// Full screen for a website or a conversation: the window goes full screen and
// W4's own chrome (the sidebar; a website's header and address bar) steps aside.
import { useEffect, useRef } from "react";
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
  // Going somewhere else (another conversation, a website from ⌘T…) leaves full screen.
  const view = useUi((s) => (s.view.type === "room" ? `room:${s.view.roomId}` : s.view.type));
  const first = useRef(view);
  useEffect(() => bridge.window.onFullScreenChange((on) => !on && useUi.getState().set({ immersive: false })), []);
  useEffect(() => {
    if (view !== first.current) exitFullScreen();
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
