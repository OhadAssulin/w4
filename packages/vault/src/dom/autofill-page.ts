// Autofill inside websites: runs in every frame of every website, where the page
// can't reach it (the desktop's isolated-world preload, iOS's own content world;
// Android has no isolated world, so its messages are only hints). It tells W4
// about login fields (focus, where they are), passes ↑ ↓ Enter Esc to the
// dropdown while it's open, notices sign-ins being sent, and fills what W4
// sends. Passwords arrive only when you pick a login in W4's own dropdown or bar.
// The transport is the caller's: Electron's IPC, WebKit's message handler, Android's listener.
import { findLoginForms, formForField, formValues, isPasswordField, isVisible, type FieldRole, type FormKind, type LoginForm } from "./fields";
import { fillForm } from "./fill";

/** A rectangle in the top page's CSS px. */
export interface PageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FieldFocus {
  role: FieldRole;
  formKind: FormKind;
  /** The field in the top page's CSS px; null inside a cross-origin iframe (we can't place it). */
  rect: PageRect | null;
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

/** page → W4: forms (a count), focus (FieldFocus), blur, key (DropdownKey), submitted (Submitted), gone, moved. */
export type PageMessage = "forms" | "focus" | "blur" | "key" | "submitted" | "gone" | "moved";
/** W4 → page: fill (FillRequest), popup (whether the dropdown is open). */
export type W4Message = "fill" | "popup";

export interface AutofillPort {
  send(kind: PageMessage, payload?: unknown): void;
  onMessage(cb: (kind: W4Message, payload: unknown) => void): void;
}

/** What one frame's autofill remembers. */
interface State {
  port: AutofillPort;
  popupOpen: boolean;
  focused: HTMLInputElement | null;
  /** The login field focused last (still set after it loses focus: clicking the dropdown or a button blurs it). */
  lastField: HTMLInputElement | null;
  /** The login form you last typed a password into (or that W4 filled): what a submit would send. */
  typedIn: HTMLInputElement | null;
  lastSent: string;
  goneWatch: ReturnType<typeof setInterval> | null;
}

const KEYS = new Set<string>(["ArrowDown", "ArrowUp", "Enter", "Escape"]);

/** A field's rectangle in the top page, through same-origin frames; null across a cross-origin one. */
function topRect(el: Element): PageRect | null {
  const r = el.getBoundingClientRect();
  let x = r.left;
  let y = r.top;
  let w: Window = window;
  while (w !== w.top) {
    const frame = w.frameElement;
    if (!frame) return null;
    const fr = frame.getBoundingClientRect();
    x += fr.left + frame.clientLeft;
    y += fr.top + frame.clientTop;
    w = w.parent;
  }
  return { x, y, width: r.width, height: r.height };
}

const inputOf = (e: Event) => {
  const t = e.composedPath()[0];
  return t instanceof HTMLInputElement ? t : null;
};

function rulesOf(field: HTMLInputElement): FieldFocus["rules"] {
  const rules: NonNullable<FieldFocus["rules"]> = {};
  if (field.maxLength > 0) rules.maxLength = field.maxLength;
  if (field.minLength > 0) rules.minLength = field.minLength;
  if (field.pattern) rules.pattern = field.pattern;
  return rules;
}

function reportFocus(st: State, field: HTMLInputElement): void {
  const found = formForField(field);
  if (!found) return;
  st.focused = field;
  st.lastField = field;
  const info: FieldFocus = {
    role: found.role,
    formKind: found.form.kind,
    rect: topRect(field),
    username: found.form.username?.value ?? "",
    ...(found.role === "new-password" ? { rules: rulesOf(field) } : {}),
  };
  st.port.send("focus", info);
}

/** Focus, blur, a click on a focused field, the keys the dropdown takes, and typing. */
function listenToFields(st: State): void {
  const on = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void) => document.addEventListener(type, fn, true);
  on("focusin", (e) => {
    const field = inputOf(e);
    if (field && e.isTrusted) reportFocus(st, field);
  });
  on("focusout", (e) => {
    if (inputOf(e) !== st.focused) return;
    st.focused = null;
    st.port.send("blur");
  });
  // Clicking a field that already has focus opens the dropdown again (as in Chrome).
  on("mousedown", (e) => {
    const field = inputOf(e);
    if (field && e.isTrusted && field === document.activeElement && !st.popupOpen) reportFocus(st, field);
  });
  on("keydown", (e) => {
    if (!e.isTrusted || !st.focused) return;
    if (st.popupOpen && KEYS.has(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      st.port.send("key", e.key as DropdownKey);
      return;
    }
    if (e.key === "ArrowDown" && !st.popupOpen) reportFocus(st, st.focused);
    if (e.key === "Enter") submitted(st, st.focused);
  });
  on("input", (e) => {
    const field = inputOf(e);
    if (!field) return;
    if (isPasswordField(field)) st.typedIn = field;
    // Typing hides the dropdown (it offers what's saved, not what you're typing).
    if (st.popupOpen && e.isTrusted) st.port.send("blur");
  });
}

/** A sign-in (or sign-up, or a username-first step) is being sent from the form around `from`. */
function submitted(st: State, from: Element): void {
  const field = from instanceof HTMLInputElement && formForField(from) ? from : st.typedIn;
  const found = field ? formForField(field) : null;
  if (!found) return;
  const values = formValues(found.form);
  if (found.form.kind !== "username" && !values.password) return;
  if (found.form.kind === "username" && !values.username) return;
  const msg: Submitted = { ...values, formKind: found.form.kind };
  const key = JSON.stringify(msg);
  if (key === st.lastSent) return;
  st.lastSent = key;
  st.port.send("submitted", msg);
  if (found.form.kind !== "username") watchGone(st, found.form);
}

/** After a submit: the password field going away (or the page leaving) means it worked. */
function watchGone(st: State, form: LoginForm): void {
  const field = form.kind === "signup" ? form.fresh[0] : form.current;
  if (st.goneWatch) clearInterval(st.goneWatch);
  const started = Date.now();
  st.goneWatch = setInterval(() => {
    const gone = !field || !field.isConnected || !isVisible(field);
    if (!gone && Date.now() - started < 20_000) return;
    if (st.goneWatch) clearInterval(st.goneWatch);
    st.goneWatch = null;
    if (gone) st.port.send("gone");
  }, 400);
}

/** Submits, clicks on a form's buttons, and leaving the page: a sign-in being sent. */
function listenToSignIns(st: State): void {
  document.addEventListener("submit", (e) => e.target instanceof Element && submitted(st, e.target), true);
  document.addEventListener(
    "click",
    (e) => {
      const target = e.composedPath()[0];
      if (!e.isTrusted || !(target instanceof Element)) return;
      const button = target.closest("button, input[type=submit], [role=button], a");
      const field = st.typedIn ?? st.lastField;
      if (button && field?.isConnected && formForField(field)?.form.container.contains(button)) submitted(st, field);
    },
    true,
  );
  // Leaving the page (a form posted, a link): the sign-in is sent if it wasn't yet. Whether it
  // worked is W4's call after the navigation (a login form on the next page means it didn't).
  window.addEventListener("pagehide", () => {
    if (st.typedIn) submitted(st, st.typedIn);
  });
  const moved = () => st.popupOpen && st.port.send("moved");
  window.addEventListener("scroll", moved, { capture: true, passive: true });
  window.addEventListener("resize", moved, { passive: true });
}

/** What W4 sends: whether its dropdown is open, and what to fill. */
function listenToW4(st: State): void {
  st.port.onMessage((kind, payload) => {
    if (kind === "popup") {
      st.popupOpen = payload === true;
      return;
    }
    const req = payload as FillRequest;
    const field = st.focused ?? (st.lastField?.isConnected ? st.lastField : null);
    const form = (field ? formForField(field)?.form : undefined) ?? findLoginForms(document)[0];
    if (!form) return;
    const done = fillForm(form, { username: typeof req.username === "string" ? req.username : undefined, password: typeof req.password === "string" ? req.password : undefined });
    if (done.password) st.typedIn = form.kind === "signup" ? (form.fresh[0] ?? null) : form.current;
  });
}

/** How many login forms show: the address bar's key. Reported on load and when the page changes. */
function reportForms(st: State): void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastCount = -1;
  const report = () => {
    timer = null;
    const count = findLoginForms(document).length;
    if (count === lastCount) return;
    lastCount = count;
    st.port.send("forms", count);
  };
  const schedule = () => {
    timer ??= setTimeout(report, 500);
  };
  const watch = () => {
    schedule();
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["type", "style", "class", "hidden"] });
  };
  // At document start (the desktop's preload, Android's script) or once the page is there (iOS's user script at its end).
  if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", watch);
  else watch();
}

/** Starts autofill in this frame (once). */
export function runAutofill(port: AutofillPort): void {
  const st: State = { port, popupOpen: false, focused: null, lastField: null, typedIn: null, lastSent: "", goneWatch: null };
  listenToFields(st);
  listenToSignIns(st);
  listenToW4(st);
  reportForms(st);
}
