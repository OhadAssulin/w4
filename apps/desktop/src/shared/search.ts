// Searching the web from what you type: Google, everywhere (the main process, the UI, phones).
// And the ⌘T box's history ranking, the same on the desktop and phones.

/** A Google search for `q`. */
export const searchUrl = (q: string): string => `https://www.google.com/search?q=${encodeURIComponent(q.trim())}`;

/** A search engine's results page (history keeps the pages you found, not the searches). */
export const isSearchUrl = (url: string): boolean => /^https:\/\/(www\.)?google\.[a-z.]+\/search\?|^https:\/\/duckduckgo\.com\/\?/.test(url);

/** What's typed for an address: a URL as it is, "github.com" over https, anything else a search. */
export function normalizeUrl(input: string): string {
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[^\s]+\.[^\s]{2,}$/.test(text) || /^localhost(:\d+)?(\/|$)/.test(text)) return `https://${text}`;
  return searchUrl(text);
}

/** A page in your history. */
export interface Visit {
  url: string;
  title: string;
  visits: number;
  lastVisit: number;
}

/** "https://www.github.com/x" → "github.com" ("" when it isn't an address). */
export function historyHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** How much a page is used: its visits (with diminishing weight), plus up to 14 for a visit in the last two weeks. */
export function frecency(v: Pick<Visit, "visits" | "lastVisit">, now: number): number {
  const ageDays = (now - v.lastVisit) / 86_400_000;
  return Math.log2(1 + v.visits) * 6 + Math.max(0, 14 - ageDays);
}

/** Matches for what's typed, best first: host prefix first, then title/URL, weighted by visits and recency. */
export function rankVisits<V extends Visit>(visits: Iterable<V>, query: string): (V & { host: string })[] {
  const q = query.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  const now = Date.now();
  const scored: Array<{ hit: V & { host: string }; score: number }> = [];
  for (const v of visits) {
    const host = historyHost(v.url);
    const path = v.url.replace(/^https?:\/\/(www\.)?/, "").toLowerCase();
    let match = 0;
    if (!q) match = 1;
    else if (host.startsWith(q)) match = 100 - Math.min(30, host.length - q.length);
    else if (path.startsWith(q)) match = 70;
    else if (v.title.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))) match = 55;
    else if (path.includes(q) || v.title.toLowerCase().includes(q)) match = 35;
    if (!match) continue;
    scored.push({ hit: { ...v, host }, score: match + frecency(v, now) });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.hit);
}
