// Device-local preferences (not synced): notifications and the unread badge.
// Muting a conversation is synced instead (w4.sidebar account data).
import { create } from "zustand";

const NOTIFY_KEY = "w4.notify.enabled";
const PREFS_KEY = "w4.notify.prefs";
const BADGE_KEY = "w4.badge.enabled";

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "false";
  } catch {
    return true;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? "true" : "false");
  } catch {
    // Storage unavailable: the preference just won't persist.
  }
}

/** What a notification shows. */
export type PreviewStyle = "full" | "sender" | "none";
/** Group conversations notify for every message, only mentions, or never. */
export type GroupScope = "all" | "mentions" | "off";

export interface NotifyPrefs {
  enabled: boolean;
  preview: PreviewStyle;
  sound: boolean;
  direct: boolean;
  groups: GroupScope;
  agents: boolean;
  approvals: boolean;
  calls: boolean;
  /** Paused until this time (ms since epoch), or not paused. */
  pausedUntil: number | null;
  /** macOS: quitting W4 leaves it in the menu bar, showing the server's notifications. */
  keepNotifying: boolean;
}

export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = {
  enabled: true,
  preview: "full",
  sound: true,
  direct: true,
  groups: "all",
  agents: true,
  approvals: true,
  calls: true,
  pausedUntil: null,
  keepNotifying: true,
};

function loadPrefs(): NotifyPrefs {
  let stored: Partial<NotifyPrefs> = {};
  try {
    stored = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<NotifyPrefs>;
  } catch {
    stored = {};
  }
  // The older on/off switch still counts.
  return { ...DEFAULT_NOTIFY_PREFS, enabled: readFlag(NOTIFY_KEY), ...stored };
}

interface PrefsState {
  notify: NotifyPrefs;
  setNotify: (patch: Partial<NotifyPrefs>) => void;
}

export const usePreferences = create<PrefsState>((set, get) => ({
  notify: loadPrefs(),
  setNotify: (patch) => {
    const notify = { ...get().notify, ...patch };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(notify));
    } catch {
      // Storage unavailable: kept for this session only.
    }
    if (patch.enabled !== undefined) writeFlag(NOTIFY_KEY, patch.enabled);
    set({ notify });
  },
}));

export const notifyPrefs = (): NotifyPrefs => usePreferences.getState().notify;

/** Show the unread count on the dock / taskbar icon (default on). */
export const badgeEnabled = (): boolean => readFlag(BADGE_KEY);
export const setBadgeEnabled = (value: boolean): void => writeFlag(BADGE_KEY, value);
