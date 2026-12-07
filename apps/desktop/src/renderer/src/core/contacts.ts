// What you call people and agents, and the pictures you chose for them.
// Private to you: kept in your own account data (w4.contacts), never sent
// to the people themselves or put in messages.
import { W4, type ContactOverride, type Contacts } from "@w4/events";
import { useContacts } from "@/stores/contacts";
import { parseContacts } from "./matrix/content";
import { markAllRooms } from "./matrix/refresh";
import { writeAccountData } from "./continuity/account-data";

/** The name you gave them, if any. */
export const nickname = (userId: string): string | undefined => useContacts.getState().overrides[userId]?.name;

/** Your name for them, else theirs. */
export const displayName = (userId: string, original: string): string => nickname(userId) ?? original;

/** The picture you chose for them: an image URL, or "emoji" (an agent's emoji tile). */
export const pictureOverride = (userId: string): string | undefined => useContacts.getState().overrides[userId]?.avatar;

/** Pure: applies a change (null clears a field; an empty entry is removed). */
export function withOverride(all: Contacts, userId: string, patch: { name?: string | null; avatar?: string | null }): Contacts {
  const current: ContactOverride = { ...(all[userId] ?? {}) };
  if (patch.name !== undefined) {
    const name = patch.name?.trim();
    if (name) current.name = name.slice(0, 60);
    else delete current.name;
  }
  if (patch.avatar !== undefined) {
    if (patch.avatar) current.avatar = patch.avatar;
    else delete current.avatar;
  }
  const next = { ...all };
  if (current.name || current.avatar) next[userId] = current;
  else delete next[userId];
  return next;
}

export function setContacts(raw: unknown): void {
  useContacts.getState().set(parseContacts(raw));
  markAllRooms();
}

/** Saves your name and/or picture for someone (null resets to theirs). */
export async function saveContact(userId: string, patch: { name?: string | null; avatar?: string | null }): Promise<void> {
  const next = withOverride(useContacts.getState().overrides, userId, patch);
  useContacts.getState().set(next);
  markAllRooms();
  // Loaded here so the pure helpers above stay usable without a Matrix client (tests).
  const { mx } = await import("./matrix/client");
  await writeAccountData(mx(), W4.CONTACTS, next);
}
