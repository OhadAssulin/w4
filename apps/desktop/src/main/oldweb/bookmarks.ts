// Bookmarks brought from another browser, for the ⌘T box (searched with your
// history, see history.ts). Kept on this device only
// (userData/oldweb-bookmarks.json). The bookmarks bar's own sites become
// pinned sites instead (main/import); everything lands here.
import { app } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const MAX = 5000;
const Bookmark = z.object({ url: z.string().max(8192), title: z.string().max(500) });
export type Bookmark = z.infer<typeof Bookmark>;

const file = () => join(app.getPath("userData"), "oldweb-bookmarks.json");
let list: Map<string, Bookmark> | null = null;

export function bookmarks(): Map<string, Bookmark> {
  if (list) return list;
  list = new Map();
  try {
    if (existsSync(file())) for (const b of z.array(Bookmark).parse(JSON.parse(readFileSync(file(), "utf8")))) list.set(b.url, b);
  } catch {
    // Corrupt: start fresh.
  }
  return list;
}

/** Adds bookmarks (again is safe: one per address, the newest title). Returns how many are in the index from this batch. */
export function importBookmarks(add: Bookmark[]): number {
  const all = bookmarks();
  let n = 0;
  for (const b of add) {
    if (!/^https?:\/\//.test(b.url)) continue;
    all.set(b.url, { url: b.url.slice(0, 8192), title: b.title.slice(0, 500) });
    n++;
  }
  const kept = [...all.values()].slice(-MAX);
  try {
    writeFileSync(file(), JSON.stringify(kept), { mode: 0o600 });
  } catch {
    // Not fatal: they just won't persist.
  }
  return n;
}
