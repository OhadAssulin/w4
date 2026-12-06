// Address normalisation and history search (same rules as the desktop main process).
import type { HistoryHit } from "../../../desktop/src/shared/ipc";
import { searchUrl } from "../../../desktop/src/shared/search";

export interface Visit {
  url: string;
  title: string;
  visits: number;
  lastVisit: number;
}

export function normalizeUrl(input: string): string {
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[^\s]+\.[^\s]{2,}$/.test(text) || /^localhost(:\d+)?(\/|$)/.test(text)) return `https://${text}`;
  return searchUrl(text);
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export function searchVisits(visits: Map<string, Visit>, query: string, limit = 8): HistoryHit[] {
  const q = query.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  const now = Date.now();
  const scored: Array<{ hit: HistoryHit; score: number }> = [];
  for (const v of visits.values()) {
    const host = hostOf(v.url);
    const path = v.url.replace(/^https?:\/\/(www\.)?/, "").toLowerCase();
    let match = 0;
    if (!q) match = 1;
    else if (host.startsWith(q)) match = 100 - Math.min(30, host.length - q.length);
    else if (path.startsWith(q)) match = 70;
    else if (v.title.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))) match = 55;
    else if (path.includes(q) || v.title.toLowerCase().includes(q)) match = 35;
    if (!match) continue;
    const frecency = Math.log2(1 + v.visits) * 6 + Math.max(0, 14 - (now - v.lastVisit) / 86_400_000);
    scored.push({ hit: { ...v, host }, score: match + frecency });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.hit);
}
