// What happens to your conversations over time: the ones you start can go
// straight into Pinned, and chats and websites outside Pinned and Favorites are
// deleted once they've been quiet for a while (quiet-rooms.ts, quiet-sites.ts). Kept in your account data
// (w4.conversations), so every device follows the same rules.
import { W4, type ConversationPrefs } from "@w4/events";
import { create } from "zustand";
import { writeAccountData } from "./continuity/account-data";
import { mx } from "./matrix/client";
import { parseConversationPrefs } from "./matrix/content";

export const useConversationPrefs = create<{ prefs: ConversationPrefs }>(() => ({ prefs: parseConversationPrefs(undefined) }));

/** From the account data (engine: on start and when another device changes it). */
export function setConversationPrefs(raw: unknown): void {
  useConversationPrefs.setState({ prefs: parseConversationPrefs(raw) });
}

/** Saves a change. Turning an auto-delete on starts its clock: nothing goes sooner than its days from now. */
export async function saveConversationPrefs(patch: Partial<ConversationPrefs>): Promise<void> {
  const before = useConversationPrefs.getState().prefs;
  const next = {
    ...before,
    ...patch,
    ...(patch.autoDelete && !before.autoDelete ? { deleteSince: Date.now() } : {}),
    ...(patch.autoDeleteSites && !before.autoDeleteSites ? { deleteSitesSince: Date.now() } : {}),
    ...(patch.autoDeleteApps && !before.autoDeleteApps ? { deleteAppsSince: Date.now() } : {}),
  };
  useConversationPrefs.setState({ prefs: next });
  try {
    await writeAccountData(mx(), W4.CONVERSATIONS, next);
  } catch (err) {
    useConversationPrefs.setState({ prefs: before });
    throw err;
  }
}
