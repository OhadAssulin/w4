// Which website each native page is (the WebTabs plugin's ids): an Old Web tab
// (its id is the tab's) or a room layout's website area (ids from AREA_BASE),
// and whose website logins and passwords it uses. W4 Passwords asks.
import { AREA_BASE } from "./webtabs";

export interface WebView {
  /** The Old Web tab (null: a room layout's website area). */
  tabId: number | null;
  profile: string;
}

const views = new Map<number, WebView>();
const closers = new Set<(id: number) => void>();

/** `cb` hears every native page that closes. */
export function onViewClosed(cb: (id: number) => void): void {
  closers.add(cb);
}

export function openedView(id: number, profile: string): void {
  views.set(id, { tabId: id < AREA_BASE ? id : null, profile });
}

export function closedView(id: number): void {
  if (!views.delete(id)) return;
  for (const cb of closers) cb(id);
}

export const viewOf = (id: number): WebView | undefined => views.get(id);
