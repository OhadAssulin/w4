// Your names for sidebar tabs ("Rename…" in a tab's menu): only you see them, in
// your sidebar. Chats, app tabs and pinned websites keep theirs in w4.sidebar
// `titles` (on all your devices), by their key: a room id, "app:<eventId>",
// "site:<url>". An open website that isn't pinned keeps its name on this device
// (site-names.ts). Pure (unit tested).
import type { Sidebar } from "@w4/events";

export const MAX_TAB_NAME = 80;
/** Kept in the account data at most (the oldest go first). */
const MAX_NAMES = 300;

/** The name to show: yours if you gave it one, else its own. */
export const nameOf = (titles: Sidebar["titles"], key: string, own: string): string => titles?.[key] ?? own;

/** Your name for `key` (trimmed, at most MAX_TAB_NAME); empty or null: its own name again. The same sidebar if nothing changes. */
export function setTabName(sidebar: Sidebar, key: string, name: string | null): Sidebar {
  const clean = (name ?? "").trim().slice(0, MAX_TAB_NAME);
  const { [key]: before, ...rest } = sidebar.titles ?? {};
  if ((before ?? "") === clean) return sidebar;
  const kept = Object.entries(rest).slice(-(MAX_NAMES - 1));
  return { ...sidebar, titles: Object.fromEntries(clean ? [...kept, [key, clean]] : kept) };
}
