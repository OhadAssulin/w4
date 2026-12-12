// A website's own window (where other browsers open a new window: window.open with
// a size, a shift-click) shows over W4 as a popup: a large card, the page inside.
// So does a link in a message or an agent's app. Its icons make it a tab, or a tab in full
// screen; the page goes along as it is.
import type { OldWebCommand, Rect } from "./ipc";

/** The popup showing (the newest, when a popup opened another). */
export interface WebPopup {
  id: number;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

export const POPUPS = {
  update: "popups:update",
  open: "popups:open",
  bounds: "popups:bounds",
  command: "popups:command",
  close: "popups:close",
  toTab: "popups:to-tab",
  snapshot: "popups:snapshot",
} as const;

/** Missing where pages aren't native views (phones): their web views open new windows themselves. */
export interface PopupsBridge {
  /** The popup showing, or null once there's none. */
  onUpdate(cb: (popup: WebPopup | null) => void): () => void;
  /** Opens `url` in a popup of its own, in that profile (a link in a message or an agent's app). */
  open(url: string, workspace: string): void;
  /** Where its page is drawn (CSS px), or null to hide it (the UI draws over it). */
  setBounds(rect: Rect | null): void;
  command(cmd: OldWebCommand): void;
  close(id: number): void;
  /** Makes it a tab (in its opener's profile) and shows it; the UI goes to that tab. */
  toTab(id: number): void;
  /** Its page as it looks now (a JPEG data: URL), to show while the UI is drawn over it. */
  snapshot(): Promise<string | null>;
}
