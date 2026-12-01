// Device-local preferences (not synced): notification behaviour.
const NOTIFY_KEY = "w4.notify.enabled";
const BADGE_KEY = "w4.badge.enabled";

function read(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "false";
  } catch {
    return true;
  }
}

function write(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? "true" : "false");
  } catch {
    // Storage unavailable: the preference just won't persist.
  }
}

/** Show a desktop notification for new messages (default on). */
export const notificationsEnabled = (): boolean => read(NOTIFY_KEY);
export const setNotificationsEnabled = (value: boolean): void => write(NOTIFY_KEY, value);

/** Show the unread count on the dock / taskbar icon (default on). */
export const badgeEnabled = (): boolean => read(BADGE_KEY);
export const setBadgeEnabled = (value: boolean): void => write(BADGE_KEY, value);
