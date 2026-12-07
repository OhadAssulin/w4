// Saved passwords from a Chromium profile: "Login Data" (saved on that device)
// and "Login Data For Account" (saved to the Google account), table `logins`.
// Federated sign-ins ("Sign in with Google") and empty passwords are skipped;
// sites you told the browser never to save become W4's "never save" list. The
// same login in both files comes once: the newest password wins.
import { join } from "node:path";
import { chromeTimeToMs, decryptValue, WrongKeyError } from "./chrome-crypto";
import { allRows, big, bytes, int, text, withSnapshot, type Row } from "./sqlite-snapshot";
import type { ImportedLogin } from "./types";

export const LOGIN_FILES = ["Login Data", "Login Data For Account"] as const;

const SELECT = `SELECT signon_realm, username_value, password_value, blacklisted_by_user, federation_url,
  date_created, date_last_used, date_password_modified, times_used FROM logins`;

/** "https://github.com/" → "https://github.com"; "android://h@com.app/" → "android://h@com.app"; null for anything else. */
export function originOfRealm(realm: string): string | null {
  if (/^https?:\/\//i.test(realm)) {
    try {
      return new URL(realm).origin;
    } catch {
      return null;
    }
  }
  if (realm.startsWith("android://")) return realm.replace(/\/+$/, "");
  return null;
}

export interface LoginsRead {
  logins: ImportedLogin[];
  never: string[];
  skipped: number;
}

/** Reads, decrypts and dedupes a profile's logins. Throws WrongKeyError if the key doesn't fit. */
export function readLogins(profilePath: string, key: Buffer): LoginsRead {
  const byKey = new Map<string, ImportedLogin>();
  const never = new Set<string>();
  let skipped = 0;
  for (const file of LOGIN_FILES) {
    const rows = withSnapshot(join(profilePath, file), (db) => allRows(db, SELECT)) ?? [];
    let failed = 0;
    let encrypted = 0;
    for (const row of rows) {
      const origin = originOfRealm(text(row.signon_realm));
      if (!origin) {
        skipped++;
        continue;
      }
      if (int(row.blacklisted_by_user) === 1) {
        never.add(origin);
        continue;
      }
      if (text(row.federation_url)) {
        skipped++;
        continue;
      }
      encrypted++;
      const login = toLogin(row, origin, key);
      if (login === "failed") failed++;
      if (!login || login === "failed") {
        skipped++;
        continue;
      }
      const k = `${login.origin}\n${login.username}`;
      const known = byKey.get(k);
      if (!known || login.modifiedAt > known.modifiedAt) byKey.set(k, login);
    }
    // A wrong key fails nearly every row (a few may decrypt to garbage by chance): don't import garbage.
    if (failed > 0 && failed * 2 >= encrypted) throw new WrongKeyError();
  }
  return { logins: [...byKey.values()], never: [...never], skipped };
}

function toLogin(row: Row, origin: string, key: Buffer): ImportedLogin | "failed" | null {
  let password: string | null;
  try {
    password = decryptValue(bytes(row.password_value), key);
  } catch (err) {
    if (err instanceof WrongKeyError) return "failed";
    throw err;
  }
  if (!password) return null;
  const createdAt = chromeTimeToMs(big(row.date_created)) ?? Date.now();
  return {
    origin,
    username: text(row.username_value),
    password,
    createdAt,
    modifiedAt: chromeTimeToMs(big(row.date_password_modified)) ?? createdAt,
    lastUsedAt: chromeTimeToMs(big(row.date_last_used)),
    timesUsed: int(row.times_used),
  };
}

/** How many logins a profile has (for the import dialog), without decrypting anything. */
export function countLogins(profilePath: string): number {
  const seen = new Set<string>();
  for (const file of LOGIN_FILES) {
    const rows =
      withSnapshot(join(profilePath, file), (db) =>
        allRows(db, "SELECT signon_realm, username_value FROM logins WHERE blacklisted_by_user = 0 AND IFNULL(federation_url, '') = '' AND length(password_value) > 0"),
      ) ?? [];
    for (const row of rows) {
      const origin = originOfRealm(text(row.signon_realm));
      if (origin) seen.add(`${origin}\n${text(row.username_value)}`);
    }
  }
  return seen.size;
}
