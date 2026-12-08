// Profiles (Arc spaces / Dia profiles): Personal, Work or any of your own.
// Each has its own conversations, websites and website logins. Which one is
// open is remembered on this device; the list syncs with your account.
import { findApp, profileOfApp } from "./sidebar-apps";
import { DEFAULT_PROFILES, HOME_PROFILE, profileOfRoom, profilesOf, type SidebarProfile } from "@w4/events";
import { useEffect } from "react";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { bridge } from "./config";
import { useConversationPrefs } from "./conversation-prefs";
import { sidebarActions } from "./matrix/sidebar";
import { profileId } from "./profile-ids";
import { activeTab, useOldWeb } from "@/screens/oldweb/oldweb-store";
import { buildSections } from "./room-model";
import { restoreView } from "./last-view";
import { isPhone } from "@/hooks/usePhone";

const KEY = "w4.profile";

export const PROFILE_COLORS = ["#5b7fb8", "#b07a3a", "#4f8f6a", "#a3557f", "#7a62b8", "#3f8f9c", "#b8584a", "#6b7a99"];

/** Your profiles, Personal first. */
export const currentProfiles = (): SidebarProfile[] => profilesOf(useRooms.getState().sidebar);

export function useProfiles(): SidebarProfile[] {
  return profilesOf(useRooms((s) => s.sidebar));
}

export function useActiveProfile(): SidebarProfile {
  const profiles = useProfiles();
  const id = useUi((s) => s.workspace);
  return profiles.find((p) => p.id === id) ?? profiles[0] ?? DEFAULT_PROFILES[0]!;
}

const lastRoomKey = (profile: string) => `w4.lastRoom.${profile}`;
/** Older builds kept one last conversation for all profiles. */
const LEGACY_LAST_ROOM = "w4.lastRoom";

/** Remembers the conversation you had open in each profile (Shell calls it). */
export function rememberRoom(profile: string, roomId: string): void {
  localStorage.setItem(LEGACY_LAST_ROOM, roomId);
  localStorage.setItem(lastRoomKey(profile), roomId);
}

/** Where to land in a profile: the conversation you left open there, else its most recent one. */
function landingRoom(id: string): string | null {
  const { rooms, sidebar } = useRooms.getState();
  const left = localStorage.getItem(lastRoomKey(id));
  if (left && rooms[left] && profileOfRoom(sidebar, left) === id) return left;
  const s = buildSections(Object.values(rooms), sidebar, id);
  return s.pinned[0]?.roomId ?? s.recent[0]?.roomId ?? null;
}

/** On launch: the conversation you left open in this profile (or, from older builds, anywhere), else its first pinned or most recent one. */
export function launchRoom(workspace: string): string | undefined {
  const { rooms, sidebar } = useRooms.getState();
  const s = buildSections(Object.values(rooms), sidebar, workspace);
  const last = localStorage.getItem(lastRoomKey(workspace)) ?? localStorage.getItem(LEGACY_LAST_ROOM);
  return (last && rooms[last]?.workspace === workspace ? last : null) ?? s.pinned[0]?.roomId ?? s.recent[0]?.roomId;
}

export function switchProfile(id: string): void {
  if (!currentProfiles().some((p) => p.id === id)) return;
  localStorage.setItem(KEY, id);
  const ui = useUi.getState();
  ui.set({ workspace: id });
  // What you had open there comes back (a phone stays on the list: the switcher is there).
  if (!isPhone() && restoreView(id)) return;
  // Like Arc, what's on screen belongs to the profile you switched to.
  const view = ui.view;
  const sidebar = useRooms.getState().sidebar;
  const app = view.type === "app" ? findApp(sidebar, view.eventId) : undefined;
  const elsewhere =
    (view.type === "room" && profileOfRoom(sidebar, view.roomId) !== id) ||
    (view.type === "oldweb" && activeTab(useOldWeb.getState())?.workspace !== id) ||
    (view.type === "app" && (!app || profileOfApp(sidebar, app) !== id));
  if (!elsewhere) return;
  const roomId = landingRoom(id);
  ui.go(roomId ? { type: "room", roomId } : { type: "home" });
}

export async function createProfile(input: { name: string; emoji?: string; color: string }): Promise<SidebarProfile> {
  const profiles = currentProfiles();
  const profile: SidebarProfile = { id: profileId(input.name, profiles.map((p) => p.id)), name: input.name.trim(), color: input.color, ...(input.emoji ? { emoji: input.emoji } : {}) };
  await sidebarActions.setProfiles([...profiles, profile]);
  switchProfile(profile.id);
  return profile;
}

export async function updateProfile(id: string, patch: Partial<Omit<SidebarProfile, "id">>): Promise<void> {
  await sidebarActions.setProfiles(currentProfiles().map((p) => (p.id === id ? { ...p, ...patch } : p)));
}

/** Deletes a profile: its conversations and websites go back to Personal. Personal stays. */
export async function deleteProfile(id: string): Promise<void> {
  if (id === HOME_PROFILE) return;
  for (const t of useOldWeb.getState().tabs) if (t.workspace === id) bridge.oldWeb.moveTo(t.id, HOME_PROFILE);
  await sidebarActions.removeProfile(currentProfiles(), id);
  if (useUi.getState().workspace === id) switchProfile(HOME_PROFILE);
}

/** If the open profile was deleted (say, on another device), fall back to Personal. */
export function useProfileGuard(): void {
  const profiles = useProfiles();
  const workspace = useUi((s) => s.workspace);
  const loaded = useRooms((s) => s.loaded);
  useEffect(() => {
    if (loaded && !profiles.some((p) => p.id === workspace)) switchProfile(HOME_PROFILE);
  }, [loaded, profiles, workspace]);
}

/** New conversations you start belong to the profile you're in, and go into Pinned if you chose that (Settings → Conversations). */
export function claimNewRoom(roomId: string): void {
  const workspace = useUi.getState().workspace;
  const pin = useConversationPrefs.getState().prefs.autoPin;
  if (workspace !== HOME_PROFILE || pin) void sidebarActions.adopt(roomId, workspace, pin).catch(() => undefined);
}
