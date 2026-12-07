// What the importer reads out of a browser profile, and where it hands it
// (the sinks: the vault, the profile's website session, pinned sites, the ⌘T
// history), so reading is testable without any of them.
import type { CookiesSetDetails } from "electron";

export interface ImportedLogin {
  /** "https://github.com" (Chrome's signon_realm without the trailing slash), or "android://…". */
  origin: string;
  username: string;
  password: string;
  /** ms since 1970. */
  createdAt: number;
  modifiedAt: number;
  lastUsedAt: number | null;
  timesUsed: number;
}

export interface ImportedBookmark {
  url: string;
  title: string;
  /** On the bookmarks bar itself (not in a folder): these become pinned sites. */
  onBar: boolean;
}

export interface ImportedVisit {
  url: string;
  title: string;
  visits: number;
  /** ms since 1970. */
  lastVisit: number;
}

export interface ImportSinks {
  /** Logins and "never save" sites into the vault for W4 profile `target`. `source`: "chrome:Default". */
  logins(target: string, logins: ImportedLogin[], never: string[], source: string): Promise<{ added: number; updated: number; skipped: number; never: number }>;
  /** Cookies into `target`'s website session. */
  cookies(target: string, cookies: CookiesSetDetails[]): Promise<{ imported: number; skipped: number }>;
  /** Bar bookmarks become pinned sites in `target`; all of them go into the ⌘T index. */
  bookmarks(target: string, bookmarks: ImportedBookmark[]): { pinned: number; indexed: number };
  history(visits: ImportedVisit[]): { imported: number };
}
