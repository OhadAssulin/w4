// Autofill's messages between website frames (preload/autofill.ts, in the
// page's isolated world), the fill dropdown (preload/popup.ts) and the main
// process (main/passwords/autofill/). A frame's origin always comes from
// Electron (the sender frame), never from these messages.
import type { FieldRole, FormKind } from "@w4/vault/dom";
import type { Rect } from "./ipc";

export const AF = {
  /** page → main: how many login forms this frame shows now. */
  forms: "w4-autofill:forms",
  /** page → main: a login field got focus (or was clicked). */
  focus: "w4-autofill:focus",
  blur: "w4-autofill:blur",
  /** page → main: ↑ ↓ Enter Esc while the dropdown is open (the page keeps focus). */
  key: "w4-autofill:key",
  /** page → main: a sign-in or sign-up is being sent. */
  submitted: "w4-autofill:submitted",
  /** page → main: after a submit, the form went away (signed in) or the page is leaving. */
  gone: "w4-autofill:gone",
  /** page → main: the page scrolled or resized (the dropdown closes). */
  moved: "w4-autofill:moved",
  /** main → page: fill these into the focused login form (or the first one showing). */
  fill: "w4-autofill:fill",
  /** main → page: the dropdown opened or closed. */
  popup: "w4-autofill:popup",
} as const;

// Login-form detection's own words for a field and a form.
export type { FieldRole, FormKind };

export interface FieldFocus {
  role: FieldRole;
  formKind: FormKind;
  /** The field in the top page's CSS px; null inside a cross-origin iframe (we can't place it). */
  rect: Rect | null;
  /** What's typed in the form's username field now. */
  username: string;
  /** A new-password field's rules, for strong passwords. */
  rules?: { minLength?: number; maxLength?: number; pattern?: string };
}

export type DropdownKey = "ArrowDown" | "ArrowUp" | "Enter" | "Escape";

export interface Submitted {
  username: string;
  password: string;
  formKind: FormKind;
}

export interface FillRequest {
  username?: string;
  password?: string;
}

/** The fill dropdown's page. */
export const POPUP = {
  /** main → popup: what to show. */
  model: "w4-popup:model",
  /** main → popup: move the selection or pick it (keys typed in the page). */
  key: "w4-popup:key",
  /** popup → main: an item was picked. */
  pick: "w4-popup:pick",
  /** popup → main: how tall its content is (CSS px). */
  size: "w4-popup:size",
} as const;

export interface PopupItem {
  /** "w4:<id>" a login, "generate" a strong password, "manage" Settings → Passwords. */
  ref: string;
  label: string;
  detail?: string;
  /** "key" a login, "spark" a strong password, "gear" manage. */
  icon: "key" | "spark" | "gear";
}

export interface PopupModel {
  title: string;
  items: PopupItem[];
  footer: PopupItem[];
  /** The card's width (CSS px); main sets it from where the dropdown goes. */
  width?: number;
}
