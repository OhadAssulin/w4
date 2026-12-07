// The browsers W4 can import from: Chromium browsers on macOS, which all keep
// profiles the same way (a "Local State" listing profiles, a folder each) and
// a keychain item ("Chrome Safe Storage") holding the secret that encrypts
// their passwords and cookies. Detection only counts: nothing is decrypted.
import { app } from "electron";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { DetectedBrowser, DetectedProfile, ImportKind } from "../../shared/import";
import { desktopConfig } from "../config";
import { readBookmarks } from "./bookmarks";
import { countCookies } from "./cookies";
import { countHistory } from "./history";
import { countLogins } from "./logins";

export interface BrowserSource {
  id: string;
  name: string;
  /** Under ~/Library/Application Support. */
  folder: string;
  keychain: { service: string; account: string };
}

const chromium = (id: string, name: string, folder: string, keychainName = name): BrowserSource => ({
  id,
  name,
  folder,
  keychain: { service: `${keychainName} Safe Storage`, account: keychainName },
});

export const BROWSERS: readonly BrowserSource[] = [
  chromium("chrome", "Chrome", "Google/Chrome"),
  chromium("dia", "Dia", "Dia/User Data"),
  chromium("arc", "Arc", "Arc/User Data"),
  chromium("brave", "Brave", "BraveSoftware/Brave-Browser"),
  chromium("edge", "Microsoft Edge", "Microsoft Edge"),
  chromium("chromium", "Chromium", "Chromium"),
  chromium("vivaldi", "Vivaldi", "Vivaldi"),
];

/**
 * Where browsers keep their data: ~/Library/Application Support (macOS only;
 * null elsewhere). The harness points it at fixture profiles (W4_IMPORT_HOME),
 * honoured only in the harness of an unpackaged build.
 */
export function importBase(): string | null {
  const override = process.env.W4_IMPORT_HOME;
  if (override && desktopConfig().harness && !app.isPackaged) return override;
  return process.platform === "darwin" ? join(homedir(), "Library", "Application Support") : null;
}

/** A profile folder name as Chromium writes them ("Default", "Profile 3"): nothing that could leave the browser's folder. */
const SAFE_DIR = /^[\w][\w .-]{0,99}$/;

interface ListedProfile {
  dir: string;
  name: string;
  email: string | null;
}

/** The profiles in a browser's Local State (profile.info_cache) that have a folder, Default first. */
export function listProfiles(root: string): ListedProfile[] {
  let cache: Record<string, { name?: unknown; user_name?: unknown }>;
  try {
    const state = JSON.parse(readFileSync(join(root, "Local State"), "utf8")) as { profile?: { info_cache?: typeof cache } };
    cache = state.profile?.info_cache ?? {};
  } catch {
    return [];
  }
  const profiles: ListedProfile[] = [];
  for (const [dir, info] of Object.entries(cache)) {
    if (!SAFE_DIR.test(dir) || dir.includes("..")) continue;
    try {
      if (!statSync(join(root, dir)).isDirectory()) continue;
    } catch {
      continue;
    }
    const name = typeof info?.name === "string" && info.name.trim() ? info.name.trim() : dir;
    const email = typeof info?.user_name === "string" && info.user_name.trim() ? info.user_name.trim() : null;
    profiles.push({ dir, name, email });
  }
  const order = (dir: string) => (dir === "Default" ? -1 : Number(/^Profile (\d+)$/.exec(dir)?.[1] ?? 1e9));
  return profiles.sort((a, b) => order(a.dir) - order(b.dir) || a.dir.localeCompare(b.dir));
}

const safeCount = (fn: () => number) => {
  try {
    return fn();
  } catch {
    return 0;
  }
};

function countAll(path: string, now: number): Record<ImportKind, number> {
  return {
    passwords: safeCount(() => countLogins(path)),
    cookies: safeCount(() => countCookies(path, now)),
    bookmarks: safeCount(() => readBookmarks(path).length),
    history: safeCount(() => countHistory(path)),
  };
}

/** The browsers installed under `base` (with a Local State), their profiles and what each holds. */
export function detectBrowsers(base: string | null, now = Date.now()): DetectedBrowser[] {
  if (!base) return [];
  const found: DetectedBrowser[] = [];
  for (const browser of BROWSERS) {
    const root = join(base, browser.folder);
    if (!existsSync(join(root, "Local State"))) continue;
    const profiles: DetectedProfile[] = listProfiles(root).map((p) => ({ ...p, counts: countAll(join(root, p.dir), now) }));
    if (profiles.length) found.push({ id: browser.id, name: browser.name, profiles });
  }
  return found;
}

/** A browser profile's folder, if `browserId` is one we know and `dir` is a profile its Local State lists. */
export function findProfile(base: string | null, browserId: string, dir: string): { browser: BrowserSource; path: string; name: string } | null {
  const browser = BROWSERS.find((b) => b.id === browserId);
  if (!base || !browser) return null;
  const root = join(base, browser.folder);
  const profile = listProfiles(root).find((p) => p.dir === dir);
  return profile ? { browser, path: join(root, profile.dir), name: profile.name } : null;
}
