// Runs an import plan: for each browser profile, the kinds asked for, into the
// sinks (the vault, the profile's website session, pinned sites, ⌘T). The
// keychain secret is read once per browser, and only if passwords or sign-ins
// are asked for. A failure (the prompt declined, a wrong key, an unreadable
// file) is reported for that profile and kind; the rest still comes in.
import type { ImportKind, ImportPlanItem, ImportProgress, ImportResultItem, ImportSummary } from "../../shared/import";
import { IMPORT_KINDS } from "../../shared/import";
import { readBookmarks } from "./bookmarks";
import { deriveKey, WrongKeyError } from "./chrome-crypto";
import { readCookies } from "./cookies";
import { readHistory } from "./history";
import { browserSecret } from "./keychain";
import { readLogins } from "./logins";
import { findProfile, importBase, type BrowserSource } from "./sources";
import type { ImportSinks } from "./types";

export type SecretReader = (browser: BrowserSource) => Promise<string>;

const LABEL: Record<ImportKind, string> = { passwords: "passwords", cookies: "sign-ins", bookmarks: "bookmarks", history: "history" };

const emptyResult = (item: ImportPlanItem): ImportResultItem => ({
  browser: item.browser,
  profileDir: item.profileDir,
  target: item.target,
  passwords: { added: 0, updated: 0, skipped: 0, never: 0 },
  cookies: { imported: 0, skipped: 0 },
  bookmarks: { pinned: 0, indexed: 0 },
  history: { imported: 0 },
  errors: [],
});

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function runImport(
  plan: ImportPlanItem[],
  sinks: ImportSinks,
  onProgress: (p: ImportProgress) => void,
  base: string | null = importBase(),
  secret: SecretReader = browserSecret,
): Promise<ImportSummary> {
  // One keychain read per browser (failures too: a declined prompt isn't asked again for its other profiles).
  const keys = new Map<string, Promise<Buffer>>();
  const keyFor = (browser: BrowserSource, report: () => void) => {
    let key = keys.get(browser.id);
    if (!key) {
      report();
      key = secret(browser).then(deriveKey);
      keys.set(browser.id, key);
    }
    return key;
  };
  const items: ImportResultItem[] = [];
  for (const item of plan) items.push(await importOne(item, sinks, onProgress, base, keyFor));
  return { items };
}

type KeyFor = (browser: BrowserSource, report: () => void) => Promise<Buffer>;

async function importOne(item: ImportPlanItem, sinks: ImportSinks, onProgress: (p: ImportProgress) => void, base: string | null, keyFor: KeyFor): Promise<ImportResultItem> {
  const result = emptyResult(item);
  const found = findProfile(base, item.browser, item.profileDir);
  if (!found) {
    result.errors.push(`That browser profile (${item.browser} "${item.profileDir}") isn't there any more.`);
    return result;
  }
  const { browser, path } = found;
  const progress = (step: ImportProgress["step"]) => onProgress({ browser: item.browser, profileDir: item.profileDir, step });
  const kinds = IMPORT_KINDS.filter((k) => item.kinds.includes(k));
  let key: Buffer | null = null;
  if (kinds.includes("passwords") || kinds.includes("cookies")) {
    try {
      key = await keyFor(browser, () => progress("keychain"));
    } catch (err) {
      result.errors.push(message(err));
    }
  }
  for (const kind of kinds) {
    if ((kind === "passwords" || kind === "cookies") && !key) continue;
    progress(kind);
    try {
      await importKind(kind, { result, sinks, path, key, source: `${item.browser}:${item.profileDir}`, target: item.target });
    } catch (err) {
      const why = err instanceof WrongKeyError ? `the key from the keychain doesn't fit` : message(err);
      result.errors.push(`Couldn't import ${LABEL[kind]} from ${browser.name} (${why}).`);
    }
  }
  return result;
}

interface KindContext {
  result: ImportResultItem;
  sinks: ImportSinks;
  path: string;
  key: Buffer | null;
  source: string;
  target: string;
}

async function importKind(kind: ImportKind, c: KindContext): Promise<void> {
  if (kind === "passwords" && c.key) {
    const read = readLogins(c.path, c.key);
    const got = await c.sinks.logins(c.target, read.logins, read.never, c.source);
    c.result.passwords = { ...got, skipped: got.skipped + read.skipped };
  } else if (kind === "cookies" && c.key) {
    const read = readCookies(c.path, c.key);
    const got = await c.sinks.cookies(c.target, read.cookies);
    c.result.cookies = { imported: got.imported, skipped: got.skipped + read.skipped };
  } else if (kind === "bookmarks") {
    c.result.bookmarks = c.sinks.bookmarks(c.target, readBookmarks(c.path));
  } else if (kind === "history") {
    c.result.history = c.sinks.history(readHistory(c.path));
  }
}
