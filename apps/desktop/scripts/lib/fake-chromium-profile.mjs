// Fake Chromium browser data for tests: a folder shaped like
// ~/Library/Application Support with Chrome / Dia / Arc profiles in it, using
// the browsers' real file names and table schemas (Login Data 43, Cookies 24),
// encrypted the way they encrypt on macOS, with TEST_SECRET standing in for
// the keychain item. The importer reads it when W4_IMPORT_HOME points here and
// W4_IMPORT_TEST_SECRET is TEST_SECRET (harness only).
//   makeFakeBrowserHome(dir, [{ id: "chrome", profiles: [{ dir: "Default", name: "Personal",
//     logins: [{ origin, username, password }], cookies: [{ host, name, value, expiresMs }],
//     bookmarks: [{ url, title, onBar }], history: [{ url, title, visits, lastVisit }] }] }])
import { createCipheriv, createHash, pbkdf2Sync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const TEST_SECRET = "w4-test-safe-storage-secret";

export const FOLDERS = {
  chrome: "Google/Chrome",
  dia: "Dia/User Data",
  arc: "Arc/User Data",
  brave: "BraveSoftware/Brave-Browser",
  edge: "Microsoft Edge",
  chromium: "Chromium",
  vivaldi: "Vivaldi",
};

const EPOCH_DELTA_MS = 11_644_473_600_000n;
/** ms since 1970 → Chrome's time (µs since 1601), as SQLite integers. */
export const chromeTime = (ms) => (BigInt(Math.trunc(ms)) + EPOCH_DELTA_MS) * 1000n;

export const chromeKey = (secret = TEST_SECRET) => pbkdf2Sync(secret, "saltysalt", 1003, 16, "sha1");

/** "v10" + AES-128-CBC (IV of 16 spaces), as Chrome on macOS stores secrets. */
export function chromeEncrypt(plain, secret = TEST_SECRET) {
  const cipher = createCipheriv("aes-128-cbc", chromeKey(secret), Buffer.alloc(16, 0x20));
  const bytes = Buffer.isBuffer(plain) ? plain : Buffer.from(plain, "utf8");
  return Buffer.concat([Buffer.from("v10"), cipher.update(bytes), cipher.final()]);
}

/** A cookie value as Cookies version 24+ stores it: SHA-256(host_key) first. */
export function chromeEncryptCookie(hostKey, value, secret = TEST_SECRET) {
  return chromeEncrypt(Buffer.concat([createHash("sha256").update(hostKey).digest(), Buffer.from(value, "utf8")]), secret);
}

const LOGINS_SQL = `CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR);
CREATE TABLE logins (origin_url VARCHAR NOT NULL, action_url VARCHAR, username_element VARCHAR, username_value VARCHAR,
  password_element VARCHAR, password_value BLOB, submit_element VARCHAR, signon_realm VARCHAR NOT NULL,
  date_created INTEGER NOT NULL, blacklisted_by_user INTEGER NOT NULL, scheme INTEGER NOT NULL, password_type INTEGER,
  times_used INTEGER, form_data BLOB, display_name VARCHAR, icon_url VARCHAR, federation_url VARCHAR, skip_zero_click INTEGER,
  generation_upload_status INTEGER, possible_username_pairs BLOB, id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_last_used INTEGER NOT NULL DEFAULT 0, moving_blocked_for BLOB, date_password_modified INTEGER NOT NULL DEFAULT 0,
  sender_email VARCHAR, sender_name VARCHAR, date_received INTEGER, sharing_notification_displayed INTEGER NOT NULL DEFAULT 0,
  keychain_identifier BLOB, sender_profile_image_url VARCHAR, date_last_filled INTEGER NOT NULL DEFAULT 0,
  actor_login_approved INTEGER NOT NULL DEFAULT 0,
  UNIQUE (origin_url, username_element, username_value, password_element, signon_realm));
INSERT INTO meta VALUES ('version', '43'), ('last_compatible_version', '40');`;

const COOKIES_SQL = `CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR);
CREATE TABLE cookies(creation_utc INTEGER NOT NULL, host_key TEXT NOT NULL, top_frame_site_key TEXT NOT NULL, name TEXT NOT NULL,
  value TEXT NOT NULL, encrypted_value BLOB NOT NULL, path TEXT NOT NULL, expires_utc INTEGER NOT NULL, is_secure INTEGER NOT NULL,
  is_httponly INTEGER NOT NULL, last_access_utc INTEGER NOT NULL, has_expires INTEGER NOT NULL, is_persistent INTEGER NOT NULL,
  priority INTEGER NOT NULL, samesite INTEGER NOT NULL, source_scheme INTEGER NOT NULL, source_port INTEGER NOT NULL,
  last_update_utc INTEGER NOT NULL, source_type INTEGER NOT NULL, has_cross_site_ancestor INTEGER NOT NULL);
INSERT INTO meta VALUES ('version', '24'), ('last_compatible_version', '24');`;

const HISTORY_SQL = `CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR);
CREATE TABLE urls(id INTEGER PRIMARY KEY AUTOINCREMENT, url LONGVARCHAR, title LONGVARCHAR, visit_count INTEGER DEFAULT 0 NOT NULL,
  typed_count INTEGER DEFAULT 0 NOT NULL, last_visit_time INTEGER NOT NULL, hidden INTEGER DEFAULT 0 NOT NULL);
INSERT INTO meta VALUES ('version', '70');`;

function db(path, schema) {
  const d = new DatabaseSync(path);
  d.exec(schema);
  return d;
}

/** Login Data or Login Data For Account. `realm` overrides the signon_realm (origin + "/" otherwise). */
function writeLogins(path, logins, secret) {
  const d = db(path, LOGINS_SQL);
  const insert = d.prepare(`INSERT INTO logins (origin_url, action_url, username_element, username_value, password_element, password_value,
    submit_element, signon_realm, date_created, blacklisted_by_user, scheme, times_used, federation_url, date_last_used, date_password_modified)
    VALUES (?, ?, 'username', ?, 'password', ?, '', ?, ?, ?, 0, ?, ?, ?, ?)`);
  const now = Date.now();
  for (const l of logins) {
    const realm = l.realm ?? `${l.origin}/`;
    const password = l.never ? Buffer.alloc(0) : l.rawPassword ?? chromeEncrypt(l.password ?? "", secret);
    insert.run(`${l.origin}/login`, `${l.origin}/session`, l.never ? "" : (l.username ?? ""), password, realm,
      chromeTime(l.createdMs ?? now - 86_400_000), l.never ? 1 : 0, l.timesUsed ?? 1, l.federationUrl ?? "",
      l.lastUsedMs ? chromeTime(l.lastUsedMs) : 0n, l.modifiedMs ? chromeTime(l.modifiedMs) : 0n);
  }
  d.close();
}

const SAME_SITE = { unspecified: -1, no_restriction: 0, none: 0, lax: 1, strict: 2 };

function writeCookies(path, cookies, secret) {
  const d = db(path, COOKIES_SQL);
  const insert = d.prepare(`INSERT INTO cookies VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 2, 443, ?, 0, 0)`);
  const now = Date.now();
  for (const c of cookies) {
    const session = Boolean(c.session);
    const enc = c.plain ? Buffer.alloc(0) : chromeEncryptCookie(c.host, c.value, secret);
    insert.run(chromeTime(now - 1000), c.host, c.partitionKey ?? "", c.name, c.plain ? c.value : "", enc, c.path ?? "/",
      session ? 0n : chromeTime(c.expiresMs ?? now + 30 * 86_400_000), c.secure === false ? 0 : 1, c.httpOnly ? 1 : 0,
      chromeTime(now), session ? 0 : 1, session ? 0 : 1, SAME_SITE[c.sameSite ?? "lax"] ?? -1, chromeTime(now));
  }
  d.close();
}

function writeHistory(path, history) {
  const d = db(path, HISTORY_SQL);
  const insert = d.prepare("INSERT INTO urls (url, title, visit_count, typed_count, last_visit_time, hidden) VALUES (?, ?, ?, 0, ?, ?)");
  for (const h of history) insert.run(h.url, h.title ?? "", h.visits ?? 1, chromeTime(h.lastVisit ?? Date.now()), h.hidden ? 1 : 0);
  d.close();
}

function bookmarksJson(bookmarks) {
  let id = 1;
  const node = (b) => ({ date_added: String(chromeTime(Date.now())), guid: crypto.randomUUID(), id: String(id++), name: b.title ?? "", type: "url", url: b.url });
  const folder = (name, children) => ({ children, date_added: "0", guid: crypto.randomUUID(), id: String(id++), name, type: "folder" });
  const bar = bookmarks.filter((b) => b.onBar).map(node);
  const inFolder = bookmarks.filter((b) => !b.onBar && !b.other).map(node);
  if (inFolder.length) bar.push(folder("Reading", inFolder));
  const roots = {
    bookmark_bar: folder("Bookmarks bar", bar),
    other: folder("Other bookmarks", bookmarks.filter((b) => b.other).map(node)),
    synced: folder("Mobile bookmarks", []),
  };
  return JSON.stringify({ checksum: "", roots, version: 1 }, null, 2);
}

/**
 * Writes the browsers into `dir` (a stand-in for ~/Library/Application Support) and returns `dir`.
 * Each profile: logins ({ origin, username, password, never?, forAccount?, federationUrl?, modifiedMs? }),
 * cookies ({ host, name, value, path?, secure?, httpOnly?, sameSite?, expiresMs?, session?, partitionKey?, plain? }),
 * bookmarks ({ url, title, onBar?, other? }; not on the bar goes in a bar folder), history ({ url, title, visits, lastVisit, hidden? }).
 */
export function makeFakeBrowserHome(dir, browsers, secret = TEST_SECRET) {
  for (const browser of browsers) {
    const root = join(dir, browser.folder ?? FOLDERS[browser.id]);
    mkdirSync(root, { recursive: true });
    const info_cache = {};
    for (const p of browser.profiles) {
      info_cache[p.dir] = { name: p.name ?? p.dir, user_name: p.email ?? "", avatar_icon: "chrome://theme/IDR_PROFILE_AVATAR_26" };
      const path = join(root, p.dir);
      mkdirSync(path, { recursive: true });
      const logins = p.logins ?? [];
      writeLogins(join(path, "Login Data"), logins.filter((l) => !l.forAccount), secret);
      writeLogins(join(path, "Login Data For Account"), logins.filter((l) => l.forAccount), secret);
      writeCookies(join(path, "Cookies"), p.cookies ?? [], secret);
      writeHistory(join(path, "History"), p.history ?? []);
      writeFileSync(join(path, "Bookmarks"), bookmarksJson(p.bookmarks ?? []));
    }
    writeFileSync(join(root, "Local State"), JSON.stringify({ profile: { info_cache, last_used: browser.profiles[0]?.dir ?? "Default" } }));
  }
  return dir;
}
