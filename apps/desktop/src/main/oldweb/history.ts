// Websites you've visited, for autocomplete in the ⌘T box. Kept on this
// device only (userData/oldweb-history.json), never sent anywhere.
import { app } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { HistoryHit } from "../../shared/ipc";
import { historyHost, isSearchUrl, rankVisits } from "../../shared/search";
import { bookmarks } from "./bookmarks";

const MAX = 2000;
const Visit = z.object({ url: z.string().max(8192), title: z.string().max(500), visits: z.number().int(), lastVisit: z.number() });
export type Visit = z.infer<typeof Visit>;

const file = () => join(app.getPath("userData"), "oldweb-history.json");
let visits: Map<string, Visit> | null = null;
let timer: NodeJS.Timeout | null = null;

function all(): Map<string, Visit> {
  if (visits) return visits;
  visits = new Map();
  try {
    if (existsSync(file())) for (const v of z.array(Visit).parse(JSON.parse(readFileSync(file(), "utf8")))) visits.set(v.url, v);
  } catch {
    // Corrupt or old format: start fresh.
  }
  return visits;
}

function flush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!visits) return;
  const list = [...visits.values()].sort((a, b) => b.lastVisit - a.lastVisit).slice(0, MAX);
  try {
    writeFileSync(file(), JSON.stringify(list), { mode: 0o600 });
  } catch {
    // Not fatal: history just won't persist.
  }
}

const save = () => (timer ??= setTimeout(flush, 1000));
app.on("will-quit", flush);

/** "https://www.github.com/x#y" → "https://www.github.com/x" (one entry per page). */
const key = (url: string) => url.replace(/#.*$/, "");

export function recordVisit(url: string, title?: string): void {
  if (!/^https?:\/\//.test(url) || isSearchUrl(url)) return;
  const k = key(url);
  const prev = all().get(k);
  all().set(k, { url: k, title: title || prev?.title || historyHost(k), visits: (prev?.visits ?? 0) + 1, lastVisit: Date.now() });
  save();
}

export function recordTitle(url: string, title: string): void {
  const v = all().get(key(url));
  if (!v || !title) return;
  v.title = title;
  save();
}

/** Visits from another browser (import). Again is safe: an address keeps its most visits and its latest visit. */
export function importVisits(list: { url: string; title: string; visits: number; lastVisit: number }[]): number {
  let n = 0;
  for (const v of list) {
    if (!/^https?:\/\//.test(v.url) || isSearchUrl(v.url)) continue;
    const k = key(v.url);
    const prev = all().get(k);
    all().set(k, {
      url: k,
      title: (prev?.title || v.title || historyHost(k)).slice(0, 500),
      visits: Math.max(prev?.visits ?? 0, Math.round(v.visits)),
      lastVisit: Math.max(prev?.lastVisit ?? 0, v.lastVisit),
    });
    n++;
  }
  save();
  return n;
}

/** Imported bookmarks you haven't visited here, as visits that never happened (so they match, but rank below what you use). */
function unvisitedBookmarks(): Visit[] {
  const visited = all();
  return [...bookmarks().values()].filter((b) => !visited.has(key(b.url))).map((b) => ({ url: b.url, title: b.title, visits: 0, lastVisit: 0 }));
}

/** Best matches for what's typed: host prefix first, then title/URL, weighted by visits and recency. */
export function searchHistory(query: string, limit = 8): HistoryHit[] {
  // One row per site for bare-host matches: prefer its most visited page.
  const seen = new Set<string>();
  return rankVisits([...all().values(), ...unvisitedBookmarks()], query)
    .filter((hit) => (seen.has(hit.url) ? false : (seen.add(hit.url), true)))
    .slice(0, limit);
}
