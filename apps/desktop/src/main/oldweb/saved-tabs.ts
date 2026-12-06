// Old Web tabs survive restarts (userData/oldweb-tabs.json): pinned sites stay
// in the sidebar like Arc's pinned tabs, and open tabs come back asleep. Cookies
// and storage live in the separate persist:oldweb session, so logins stay too.
import { app } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/** Unpinned tabs not used for this long are archived (closed) on the next launch, like Arc. */
export const ARCHIVE_AFTER_MS = 12 * 60 * 60 * 1000;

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

const SavedState = z.object({ tabs: z.array(SavedTab).max(500), nextId: z.number().int().positive() });

const file = () => join(app.getPath("userData"), "oldweb-tabs.json");

export function loadTabs(now = Date.now()): { tabs: SavedTab[]; nextId: number } {
  try {
    if (!existsSync(file())) return { tabs: [], nextId: 1 };
    const state = SavedState.parse(JSON.parse(readFileSync(file(), "utf8")));
    const tabs = state.tabs.filter((t) => t.pinned || now - t.lastActiveAt < ARCHIVE_AFTER_MS).map((t) => ({ ...t, openedAt: t.openedAt ?? t.lastActiveAt }));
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
  pending = state;
  timer ??= setTimeout(flush, 400);
}

app.on("will-quit", flush);
