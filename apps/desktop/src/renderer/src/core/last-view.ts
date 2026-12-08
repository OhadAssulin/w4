// What you had open in each profile (a conversation, a website, the store,
// settings…), kept on this device: switching back to a profile brings it back.
import { profileOfRoom } from "@w4/events";
import { activeTab, showSite, useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useRooms } from "@/stores/rooms";
import { findApp, profileOfApp } from "./sidebar-apps";
import { useUi, type View } from "@/stores/ui";

type Saved = Exclude<View, { type: "oldweb" }> | { type: "oldweb"; tabId: number; url: string };

const key = (profile: string) => `w4.lastView.${profile}`;

function read(profile: string): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(profile)) ?? "null") as Saved | null;
    return v && typeof v === "object" && typeof v.type === "string" ? v : null;
  } catch {
    return null;
  }
}

/** Shell calls it when what's on screen changes. */
export function rememberView(profile: string, view: View): void {
  if (view.type !== "oldweb") return localStorage.setItem(key(profile), JSON.stringify(view satisfies Saved));
  const s = useOldWeb.getState();
  const tab = activeTab(s);
  // The start page of a new tab isn't somewhere to come back to.
  if (!tab || s.draft) return;
  localStorage.setItem(key(profile), JSON.stringify({ type: "oldweb", tabId: tab.id, url: tab.url } satisfies Saved));
}

/** Opens what you had open in `profile`, if it's still there (and still in that profile). */
export function restoreView(profile: string): boolean {
  const saved = read(profile);
  if (!saved) return false;
  const ui = useUi.getState();
  if (saved.type === "room") {
    const { rooms, sidebar } = useRooms.getState();
    if (!rooms[saved.roomId] || profileOfRoom(sidebar, saved.roomId) !== profile) return false;
    ui.go({ type: "room", roomId: saved.roomId });
    return true;
  }
  if (saved.type === "app") {
    // A tab you've closed since (or one in another profile now) isn't there to come back to.
    const app = findApp(useRooms.getState().sidebar, saved.eventId);
    if (!app || profileOfApp(useRooms.getState().sidebar, app) !== profile) return false;
    ui.go(saved);
    return true;
  }
  if (saved.type === "oldweb") {
    const tabs = useOldWeb.getState().tabs.filter((t) => t.workspace === profile);
    // Tab ids are this run's: after a restart the same page is found by its address.
    const tab = tabs.find((t) => t.id === saved.tabId) ?? tabs.find((t) => t.url === saved.url || t.pinnedUrl === saved.url);
    if (!tab) return false;
    showSite(tab.id);
    return true;
  }
  ui.go(saved);
  return true;
}
