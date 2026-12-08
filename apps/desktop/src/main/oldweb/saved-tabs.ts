// Old Web tabs survive restarts (userData/oldweb-tabs.json): pinned sites stay
// in the sidebar like Arc's pinned tabs, and open tabs come back asleep until
// "Delete quiet websites" closes them (Settings → Conversations, in the renderer).
// Cookies and storage live in the separate persist:oldweb session, so logins stay too.
import { app } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/** At most this many are saved: the pinned ones, then the most recently used. */
const MAX_SAVED = 500;

const SavedTab = z.object({
  id: z.number().int().positive(),
  url: z.string().max(8192),
  title: z.string().max(500),
  favicon: z.string().max(100_000).nullable(),
  pinned: z.boolean(),
  /** Where a pinned site started; "back to pinned page" returns here. */
  pinnedUrl: z.string().max(8192).nullable(),
  workspace: z.string().max(40),
  lastActiveAt: z.number(),
  /** Missing in tabs saved before it existed: they take lastActiveAt (see loadTabs). */
  openedAt: z.number().optional(),
});
export type SavedTab = z.infer<typeof SavedTab>;

const SavedState = z.object({ tabs: z.array(SavedTab).max(MAX_SAVED), nextId: z.number().int().positive() });

const file = () => join(app.getPath("userData"), "oldweb-tabs.json");

export function loadTabs(): { tabs: SavedTab[]; nextId: number } {
  try {
    if (!existsSync(file())) return { tabs: [], nextId: 1 };
    const state = SavedState.parse(JSON.parse(readFileSync(file(), "utf8")));
    const tabs = state.tabs.map((t) => ({ ...t, openedAt: t.openedAt ?? t.lastActiveAt }));
    return { tabs, nextId: state.nextId };
  } catch {
    return { tabs: [], nextId: 1 };
  }
}

let timer: NodeJS.Timeout | null = null;
let pending: { tabs: SavedTab[]; nextId: number } | null = null;

function flush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!pending) return;
  try {
    writeFileSync(file(), JSON.stringify(pending), { mode: 0o600 });
  } catch {
    // Disk full / read-only: tabs just won't be restored next time.
  }
  pending = null;
}

/** Saves soon (coalescing bursts of title/favicon updates); always flushed on quit. */
export function saveTabs(state: { tabs: SavedTab[]; nextId: number }): void {
  const kept = state.tabs.length <= MAX_SAVED ? state.tabs : [...state.tabs].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastActiveAt - a.lastActiveAt).slice(0, MAX_SAVED);
  pending = { ...state, tabs: kept };
  timer ??= setTimeout(flush, 400);
}

app.on("will-quit", flush);
