// Sign-ins from a Chromium profile: its persistent, unexpired cookies, as
// Electron's cookies.set() takes them. Session cookies and expired ones aren't
// brought (they'd be gone in that browser too); partitioned cookies (CHIPS,
// `top_frame_site_key` set) are skipped, as cookies.set() can't place them.
import type { CookiesSetDetails } from "electron";
import { join } from "node:path";
import { chromeTimeToMs, decryptCookieValue, msToChromeTime } from "./chrome-crypto";
import { allRows, big, bytes, int, metaVersion, text, withSnapshot, type Row } from "./sqlite-snapshot";

const SAME_SITE: Record<number, CookiesSetDetails["sameSite"]> = { [-1]: "unspecified", 0: "no_restriction", 1: "lax", 2: "strict" };

const SELECT = `SELECT host_key, top_frame_site_key, name, value, encrypted_value, path, expires_utc,
  is_secure, is_httponly, has_expires, is_persistent, samesite FROM cookies`;

export interface CookiesRead {
  cookies: CookiesSetDetails[];
  /** Not brought for a reason worth counting: partitioned, or undecryptable. */
  skipped: number;
}

/** Throws WrongKeyError if the key doesn't fit (the whole profile's cookies are then left out). */
export function readCookies(profilePath: string, key: Buffer, now = Date.now()): CookiesRead {
  const out: CookiesRead = { cookies: [], skipped: 0 };
  withSnapshot(join(profilePath, "Cookies"), (db) => {
    const version = metaVersion(db);
    for (const row of allRows(db, SELECT)) {
      const expiresMs = chromeTimeToMs(big(row.expires_utc));
      if (int(row.is_persistent) !== 1 || int(row.has_expires) !== 1 || expiresMs === null || expiresMs <= now) continue;
      const cookie = toCookie(row, key, version, expiresMs);
      if (cookie) out.cookies.push(cookie);
      else out.skipped++;
    }
  });
  return out;
}

function toCookie(row: Row, key: Buffer, version: number, expiresMs: number): CookiesSetDetails | null {
  const hostKey = text(row.host_key);
  const host = hostKey.replace(/^\./, "");
  const name = text(row.name);
  if (!host || !name || text(row.top_frame_site_key)) return null;
  const value = text(row.value) || decryptCookieValue(bytes(row.encrypted_value), key, hostKey, version);
  if (value === null) return null;
  const secure = int(row.is_secure) === 1;
  const path = text(row.path) || "/";
  const cookie: CookiesSetDetails = {
    url: `${secure ? "https" : "http"}://${host}${path.startsWith("/") ? path : `/${path}`}`,
    name,
    value,
    path,
    secure,
    httpOnly: int(row.is_httponly) === 1,
    sameSite: SAME_SITE[int(row.samesite)] ?? "unspecified",
    expirationDate: expiresMs / 1000,
  };
  // A leading dot means "this domain and its subdomains"; without one it's host-only. __Host- cookies are always host-only.
  if (hostKey.startsWith(".") && !name.startsWith("__Host-")) cookie.domain = hostKey;
  return cookie;
}

/** How many cookies would come (persistent, unexpired, not partitioned), without decrypting anything. */
export function countCookies(profilePath: string, now = Date.now()): number {
  const rows = withSnapshot(join(profilePath, "Cookies"), (db) =>
    allRows(db, "SELECT COUNT(*) AS n FROM cookies WHERE is_persistent = 1 AND has_expires = 1 AND expires_utc > ? AND top_frame_site_key = ''", msToChromeTime(now)),
  );
  return int(rows?.[0]?.n);
}
