// W4 Passwords between the main process (which holds the vault) and the UI.
// The UI gets logins without their passwords; a password reaches it only when
// you ask to see one (after Touch ID). See docs/plan/passwords/2-password-manager.md.
import type { DetectedBrowser, ImportPlanItem, ImportProgress, ImportSummary } from "./import";
import type { PopupItem } from "./autofill";
import type { Rect } from "./ipc";

export interface PasswordLogin {
  id: string;
  profile: string;
  origins: string[];
  /** The first origin's host, for showing ("github.com"). */
  host: string;
  username: string;
  createdAt: number;
  updatedAt: number;
  lastUsedAt?: number;
  timesUsed: number;
  /** "chrome:Default" when it came from another browser. */
  source?: string;
  hasNote: boolean;
}

export interface PasswordNever {
  id: string;
  profile: string;
  origin: string;
  host: string;
}

export interface PasswordsState {
  /** False while no one is signed in, or this Mac's keychain isn't available. */
  available: boolean;
  logins: PasswordLogin[];
  never: PasswordNever[];
}

export interface PasswordInput {
  profile: string;
  /** A website address ("github.com", "https://github.com/login"). */
  site: string;
  username: string;
  password: string;
  note?: string;
}

export interface PasswordPatch {
  username?: string;
  password?: string;
  note?: string;
  /** Websites addresses it's used on (the first is where it was saved). */
  sites?: string[];
  profile?: string;
}

export type PasswordsResult = { ok: true } | { ok: false; error: string };

/** "Save password for github.com?" after you sign in (or update, if it changed). */
export interface SaveOffer {
  id: string;
  kind: "save" | "update";
  host: string;
  username: string;
  profile: string;
  /** The website tab it's about (null: a room layout's website area). */
  tabId: number | null;
  /** W4 made this password up (a strong password on a sign-up form). */
  generated: boolean;
}

export type OfferAnswer = "save" | "never" | "dismiss";

/** A tab whose page has a login form you have logins for: the address bar shows a key. */
export interface KeyState {
  tabId: number;
  logins: number;
}

/**
 * Phones: the fill bar above a website (its logins for the page's login form, or
 * a strong password for a new-password field). The desktop shows a dropdown from
 * the main process instead.
 */
export interface FillBar {
  /** The website tab it's for. */
  tabId: number;
  title: string;
  items: PopupItem[];
}

export interface PasswordsBridge {
  state(): Promise<PasswordsState>;
  onChange(cb: () => void): () => void;
  add(input: PasswordInput): Promise<PasswordsResult>;
  update(id: string, patch: PasswordPatch): Promise<PasswordsResult>;
  remove(id: string): Promise<void>;
  removeNever(id: string): Promise<void>;
  /** The password and note (asks for Touch ID first); null if you didn't confirm. */
  reveal(id: string): Promise<{ password: string; note: string } | null>;
  /** Copies in the main process (the password never reaches the UI); clears the clipboard after a minute. */
  copy(id: string, what: "username" | "password"): Promise<boolean>;
  /** All logins as a CSV file (Chrome's columns), where you choose (asks for Touch ID first). */
  exportCsv(): Promise<PasswordsResult>;
  onOffers(cb: (offers: SaveOffer[]) => void): () => void;
  answerOffer(id: string, answer: OfferAnswer): void;
  onKeys(cb: (keys: KeyState[]) => void): () => void;
  /** The address bar's key was clicked: show that tab's logins under it (`rect`: the key, in window px). */
  openKey(tabId: number, rect: Rect): void;
  /** "Manage passwords…" in the fill dropdown. */
  onManage(cb: () => void): () => void;
  /** Phones: each tab's fill bar (tabs without one aren't listed). */
  onFillBars?(cb: (bars: FillBar[]) => void): () => void;
  /** Phones: an item of a tab's fill bar was tapped (its ref), or "dismiss". */
  pickFill?(tabId: number, ref: string): void;
}

export interface BrowserImportBridge {
  detect(): Promise<DetectedBrowser[]>;
  run(plan: ImportPlanItem[]): Promise<ImportSummary>;
  onProgress(cb: (p: ImportProgress) => void): () => void;
}

export const PW = {
  state: "passwords:state",
  changed: "passwords:changed",
  add: "passwords:add",
  update: "passwords:update",
  remove: "passwords:remove",
  removeNever: "passwords:remove-never",
  reveal: "passwords:reveal",
  copy: "passwords:copy",
  exportCsv: "passwords:export",
  offers: "passwords:offers",
  answerOffer: "passwords:answer-offer",
  keys: "passwords:keys",
  openKey: "passwords:open-key",
  manage: "passwords:manage",
  importDetect: "import:detect",
  importRun: "import:run",
  importProgress: "import:progress",
} as const;
