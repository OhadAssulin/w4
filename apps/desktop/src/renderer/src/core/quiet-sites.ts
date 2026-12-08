// Which open websites auto-delete closes (Settings → Conversations, "Delete quiet
// websites"): this device's tabs that aren't pinned (favorites are pinned too),
// not shown for the days you chose. Its clock starts when it does
// (`deleteSitesSince`), so turning it on never closes anything at once. Pure (unit tested).
import type { ConversationPrefs } from "@w4/events";
import { DAY_MS } from "./quiet-rooms";

export interface SiteActivity {
  id: number;
  pinned: boolean;
  /** When it was last shown (ms since epoch). */
  lastActiveAt: number;
}

/** The tabs to close now; never those in `keep` (the one you're on). */
export function quietSites(
  tabs: SiteActivity[],
  prefs: Pick<ConversationPrefs, "autoDeleteSites" | "deleteSitesAfterDays" | "deleteSitesSince">,
  now: number,
  keep: ReadonlySet<number> = new Set(),
): number[] {
  if (!prefs.autoDeleteSites || prefs.deleteSitesSince === undefined) return [];
  const cutoff = now - prefs.deleteSitesAfterDays * DAY_MS;
  if (prefs.deleteSitesSince > cutoff) return [];
  return tabs.filter((t) => !t.pinned && t.lastActiveAt <= cutoff && !keep.has(t.id)).map((t) => t.id);
}
