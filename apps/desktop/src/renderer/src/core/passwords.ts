// W4 Passwords in the UI: the logins (without passwords) for Settings →
// Passwords, the save offers waiting for an answer, and which tabs get the
// address bar's key. The vault itself is in the main process (bridge.passwords).
import { create } from "zustand";
import type { FillBar, KeyState, PasswordsState, SaveOffer } from "../../../shared/passwords";
import { useUi } from "@/stores/ui";
import { bridge } from "./config";

interface PasswordsStore {
  state: PasswordsState;
  loaded: boolean;
  offers: SaveOffer[];
  /** Tab id → how many of your logins fit its page's login form. */
  keys: Record<number, number>;
  /** Open Settings → Passwords with the importer showing (the start page's link). */
  importRequested: boolean;
  /** Phones: each tab's fill bar (its logins, or a strong password). */
  fillBars: FillBar[];
}

export const usePasswords = create<PasswordsStore>(() => ({
  state: { available: false, logins: [], never: [] },
  loaded: false,
  offers: [],
  keys: {},
  importRequested: false,
  fillBars: [],
}));

/** Settings → Passwords, with "Import from another browser" open. */
export function openImport(): void {
  usePasswords.setState({ importRequested: true });
  useUi.getState().go({ type: "settings", tab: "passwords" });
}

export const passwords = bridge.passwords;

export async function refreshPasswords(): Promise<void> {
  if (!passwords) return;
  const state = await passwords.state().catch(() => null);
  if (state) usePasswords.setState({ state, loaded: true });
}

let started = false;

/** Listens to the main process (once): vault changes, save offers, the keys, "Manage passwords…". */
export function startPasswords(): void {
  if (started || !passwords) return;
  started = true;
  passwords.onChange(() => void refreshPasswords());
  passwords.onOffers((offers) => usePasswords.setState({ offers }));
  passwords.onKeys((list: KeyState[]) => usePasswords.setState({ keys: Object.fromEntries(list.filter((k) => k.logins > 0).map((k) => [k.tabId, k.logins])) }));
  passwords.onManage(() => useUi.getState().go({ type: "settings", tab: "passwords" }));
  passwords.onFillBars?.((fillBars) => usePasswords.setState({ fillBars }));
  void refreshPasswords();
}

/** The save offer for a tab (the newest), if there is one. */
export const offerFor = (offers: SaveOffer[], tabId: number | undefined) => (tabId === undefined ? undefined : offers.filter((o) => o.tabId === tabId).at(-1));
