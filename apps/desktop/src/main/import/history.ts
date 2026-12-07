// History from a Chromium profile ("History", table `urls`): websites only,
// not hidden ones (subframes, redirects), ranked like W4's own ⌘T history
// (visits and recency) and cut to the best `limit`, which is what W4 keeps.
import { join } from "node:path";
import { chromeTimeToMs } from "./chrome-crypto";
import { allRows, big, int, text, withSnapshot } from "./sqlite-snapshot";
import type { ImportedVisit } from "./types";

const WEB = "hidden = 0 AND (url LIKE 'http://%' OR url LIKE 'https://%')";

export function readHistory(profilePath: string, limit = 2000, now = Date.now()): ImportedVisit[] {
  const rows = withSnapshot(join(profilePath, "History"), (db) => allRows(db, `SELECT url, title, visit_count, last_visit_time FROM urls WHERE ${WEB}`)) ?? [];
  const scored: { visit: ImportedVisit; score: number }[] = [];
  for (const row of rows) {
    const url = text(row.url);
    if (url.length > 8192) continue;
    const lastVisit = chromeTimeToMs(big(row.last_visit_time)) ?? 0;
    const visits = Math.max(1, int(row.visit_count));
    const ageDays = (now - lastVisit) / 86_400_000;
    scored.push({ visit: { url, title: text(row.title).slice(0, 500), visits, lastVisit }, score: Math.log2(1 + visits) * 6 + Math.max(0, 14 - ageDays) });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.visit);
}

export function countHistory(profilePath: string): number {
  const rows = withSnapshot(join(profilePath, "History"), (db) => allRows(db, `SELECT COUNT(*) AS n FROM urls WHERE ${WEB}`));
  return int(rows?.[0]?.n);
}
