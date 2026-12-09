// Agents' apps as sidebar tabs (w4.sidebar `apps`): you make one from an app's
// card ("Add to sidebar"); it shows in Recent (by when you added it), or in
// Pinned or Favorites once you put it there (its key, "app:<eventId>", in their
// orders), until you close it. "Delete quiet apps" closes the ones outside
// Pinned and Favorites you haven't opened for a while. Pure (unit tested).
import { HOME_PROFILE, profilesOf, type ConversationPrefs, type Sidebar, type SidebarApp } from "@w4/events";
import { DAY_MS } from "./quiet-rooms";

const MAX_APPS = 100;
/** Opening a tab updates when you last used it at most this often (it's saved to your account). */
const TOUCH_EVERY_MS = 60 * 60 * 1000;

export const appKey = (eventId: string) => `app:${eventId}`;
export const isAppKey = (key: string) => key.startsWith("app:");

/** The profile an app tab shows in: its own if that profile still exists, else Personal. */
export function profileOfApp(sidebar: Pick<Sidebar, "profiles">, app: Pick<SidebarApp, "profile">): string {
  return profilesOf(sidebar).some((p) => p.id === app.profile) ? app.profile : HOME_PROFILE;
}

/** The app tabs in `profile`'s sidebar. */
export function appsIn(sidebar: Pick<Sidebar, "apps" | "profiles">, profile: string): SidebarApp[] {
  return (sidebar.apps ?? []).filter((a) => profileOfApp(sidebar, a) === profile);
}

export const findApp = (sidebar: Pick<Sidebar, "apps">, eventId: string): SidebarApp | undefined => sidebar.apps?.find((a) => a.eventId === eventId);

/** A tab for an app (again: the same one); in Recent, as new. */
export function addApp(sidebar: Sidebar, app: Omit<SidebarApp, "openedAt" | "lastActiveAt">, now: number): Sidebar {
  if (findApp(sidebar, app.eventId)) return sidebar;
  const apps = [...(sidebar.apps ?? []), { ...app, openedAt: now, lastActiveAt: now }].slice(-MAX_APPS);
  return { ...sidebar, apps };
}

/** Closes app tabs (`keys`: "app:<eventId>"): out of the sidebar, every order, and your names for them. */
export function closeApps(sidebar: Sidebar, keys: string[]): Sidebar {
  const gone = new Set(keys);
  if (!(sidebar.apps ?? []).some((a) => gone.has(appKey(a.eventId)))) return sidebar;
  const keep = (k: string) => !gone.has(k);
  return {
    ...sidebar,
    apps: (sidebar.apps ?? []).filter((a) => keep(appKey(a.eventId))),
    pinned: sidebar.pinned.filter(keep),
    ...(sidebar.favorites ? { favorites: sidebar.favorites.filter(keep) } : {}),
    ...(sidebar.recent ? { recent: sidebar.recent.filter(keep) } : {}),
    ...(sidebar.titles ? { titles: Object.fromEntries(Object.entries(sidebar.titles).filter(([k]) => keep(k))) } : {}),
  };
}

/** Its card changed (its agent renamed it, gave it another icon): the tab's stored copy follows. Same sidebar when nothing differs. */
export function refreshApp(sidebar: Sidebar, eventId: string, title: string, icon: string): Sidebar {
  const app = findApp(sidebar, eventId);
  if (!app || (app.title === title && app.icon === icon)) return sidebar;
  return { ...sidebar, apps: (sidebar.apps ?? []).map((a) => (a.eventId === eventId ? { ...a, title: title.slice(0, 120), icon } : a)) };
}

/** You opened it: when it was last used, unless that was within the hour (the same sidebar: nothing to save). */
export function touchApp(sidebar: Sidebar, eventId: string, now: number): Sidebar {
  const app = findApp(sidebar, eventId);
  if (!app || now - app.lastActiveAt < TOUCH_EVERY_MS) return sidebar;
  return { ...sidebar, apps: (sidebar.apps ?? []).map((a) => (a.eventId === eventId ? { ...a, lastActiveAt: now } : a)) };
}

/** The app tabs "Delete quiet apps" closes now (keys); never pinned ones, favorites, or those in `keep`. */
export function quietApps(
  sidebar: Pick<Sidebar, "apps" | "pinned" | "favorites">,
  prefs: Pick<ConversationPrefs, "autoDeleteApps" | "deleteAppsAfterDays" | "deleteAppsSince">,
  now: number,
  keep: ReadonlySet<string> = new Set(),
): string[] {
  if (!prefs.autoDeleteApps || prefs.deleteAppsSince === undefined) return [];
  const cutoff = now - prefs.deleteAppsAfterDays * DAY_MS;
  if (prefs.deleteAppsSince > cutoff) return [];
  const placed = new Set([...sidebar.pinned, ...(sidebar.favorites ?? [])]);
  return (sidebar.apps ?? [])
    .map((a) => ({ key: appKey(a.eventId), a }))
    .filter(({ key, a }) => a.lastActiveAt <= cutoff && !placed.has(key) && !keep.has(key))
    .map(({ key }) => key);
}
