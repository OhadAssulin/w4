// Import from another browser (Chrome, Dia, Arc…): what the main process finds,
// what the UI asks it to bring, and what came in. See docs/plan/passwords/1-import.md.

export type ImportKind = "passwords" | "cookies" | "bookmarks" | "history";
export const IMPORT_KINDS: readonly ImportKind[] = ["passwords", "cookies", "bookmarks", "history"];

export interface DetectedProfile {
  /** The profile's folder: "Default", "Profile 1". */
  dir: string;
  /** Its name in that browser ("Personal", "Work", or the account's name). */
  name: string;
  /** The account it's signed in with, if any. */
  email: string | null;
  /** How many of each there are (passwords: saved logins, not "never" sites; cookies: unexpired persistent ones). */
  counts: Record<ImportKind, number>;
}

export interface DetectedBrowser {
  /** "chrome", "dia", "arc", "brave", "edge", "chromium", "vivaldi". */
  id: string;
  name: string;
  profiles: DetectedProfile[];
}

export interface ImportPlanItem {
  browser: string;
  profileDir: string;
  /** The W4 profile it goes into (the UI creates a new one first if asked). */
  target: string;
  kinds: ImportKind[];
}

export interface ImportResultItem {
  browser: string;
  profileDir: string;
  target: string;
  passwords: { added: number; updated: number; skipped: number; never: number };
  cookies: { imported: number; skipped: number };
  bookmarks: { pinned: number; indexed: number };
  history: { imported: number };
  /** What went wrong, in words for the UI ("Couldn't read Chrome's passwords: …"). */
  errors: string[];
}

export interface ImportSummary {
  items: ImportResultItem[];
}

export interface ImportProgress {
  browser: string;
  profileDir: string;
  /** "keychain": waiting for the macOS keychain prompt. */
  step: ImportKind | "keychain";
}
