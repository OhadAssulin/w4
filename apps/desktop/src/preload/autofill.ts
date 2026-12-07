// Autofill inside websites: runs in every frame of every website (tabs and
// room layouts' website areas), in the isolated world: the page can't reach
// it, and it exposes nothing to the page. It tells the main process about
// login fields (focus, where they are), passes ↑ ↓ Enter Esc to the dropdown
// while it's open, notices sign-ins being sent, and fills what main sends.
// Passwords arrive only when you pick a login in W4's own dropdown.
import { ipcRenderer } from "electron";
import { fillForm, findLoginForms, formForField, formValues, isPasswordField, isVisible, type LoginForm } from "@w4/vault/dom";
import { AF, type DropdownKey, type FieldFocus, type FillRequest, type Submitted } from "../shared/autofill";
import type { Rect } from "../shared/ipc";

const KEYS = new Set<string>(["ArrowDown", "ArrowUp", "Enter", "Escape"]);
let popupOpen = false;
let focused: HTMLInputElement | null = null;
/** The login field focused last (still set after it loses focus: clicking the dropdown or a button blurs it). */
let lastField: HTMLInputElement | null = null;
/** The login form you last typed a password into (or that W4 filled): what a submit would send. */
let typedIn: HTMLInputElement | null = null;
let lastSent = "";
let goneWatch: ReturnType<typeof setInterval> | null = null;

/** A field's rectangle in the top page, through same-origin frames; null across a cross-origin one. */
function topRect(el: Element): Rect | null {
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

function reportFocus(field: HTMLInputElement): void {
  const found = formForField(field);
  if (!found) return;
  focused = field;
  lastField = field;
  const info: FieldFocus = {
    role: found.role,
    formKind: found.form.kind,
    rect: topRect(field),
    username: found.form.username?.value ?? "",
    ...(found.role === "new-password" ? { rules: rulesOf(field) } : {}),
  };
  ipcRenderer.send(AF.focus, info);
}

document.addEventListener(
  "focusin",
  (e) => {
    const field = inputOf(e);
    if (field && e.isTrusted) reportFocus(field);
  },
  true,
);
document.addEventListener(
  "focusout",
  (e) => {
    if (inputOf(e) !== focused) return;
    focused = null;
    ipcRenderer.send(AF.blur);
  },
  true,
);
// Clicking a field that already has focus opens the dropdown again (as in Chrome).
document.addEventListener(
  "mousedown",
  (e) => {
    const field = inputOf(e);
    if (field && e.isTrusted && field === document.activeElement && !popupOpen) reportFocus(field);
  },
  true,
);

document.addEventListener(
  "keydown",
  (e) => {
    if (!e.isTrusted || !focused) return;
    if (popupOpen && KEYS.has(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      ipcRenderer.send(AF.key, e.key as DropdownKey);
      return;
    }
    if (e.key === "ArrowDown" && !popupOpen) reportFocus(focused);
    if (e.key === "Enter") submitted(focused);
  },
  true,
);

document.addEventListener(
  "input",
  (e) => {
    const field = inputOf(e);
    if (!field) return;
    if (isPasswordField(field)) typedIn = field;
    // Typing hides the dropdown (it offers what's saved, not what you're typing).
    if (popupOpen && e.isTrusted) ipcRenderer.send(AF.blur);
  },
  true,
);

/** A sign-in (or sign-up, or a username-first step) is being sent from the form around `from`. */
function submitted(from: Element): void {
  const field = from instanceof HTMLInputElement && formForField(from) ? from : typedIn;
  const found = field ? formForField(field) : null;
  if (!found) return;
  const values = formValues(found.form);
  if (found.form.kind !== "username" && !values.password) return;
  if (found.form.kind === "username" && !values.username) return;
  const msg: Submitted = { ...values, formKind: found.form.kind };
  const key = JSON.stringify(msg);
  if (key === lastSent) return;
  lastSent = key;
  ipcRenderer.send(AF.submitted, msg);
  if (found.form.kind !== "username") watchGone(found.form);
}

/** After a submit: the password field going away (or the page leaving) means it worked. */
function watchGone(form: LoginForm): void {
  const field = form.kind === "signup" ? form.fresh[0] : form.current;
  if (goneWatch) clearInterval(goneWatch);
  const started = Date.now();
  goneWatch = setInterval(() => {
    const gone = !field || !field.isConnected || !isVisible(field);
    if (!gone && Date.now() - started < 20_000) return;
    if (goneWatch) clearInterval(goneWatch);
    goneWatch = null;
    if (gone) ipcRenderer.send(AF.gone);
  }, 400);
}

document.addEventListener("submit", (e) => e.target instanceof Element && submitted(e.target), true);
document.addEventListener(
  "click",
  (e) => {
    const target = e.composedPath()[0];
    if (!e.isTrusted || !(target instanceof Element)) return;
    const button = target.closest("button, input[type=submit], [role=button], a");
    const field = typedIn ?? lastField;
    if (button && field?.isConnected && formForField(field)?.form.container.contains(button)) submitted(field);
  },
  true,
);
// Leaving the page (a form posted, a link): the sign-in is sent if it wasn't yet. Whether it
// worked is main's call after the navigation (a login form on the next page means it didn't).
window.addEventListener("pagehide", () => {
  if (typedIn) submitted(typedIn);
});

const moved = () => popupOpen && ipcRenderer.send(AF.moved);
window.addEventListener("scroll", moved, { capture: true, passive: true });
window.addEventListener("resize", moved, { passive: true });

ipcRenderer.on(AF.popup, (_e, open: boolean) => {
  popupOpen = open;
});

ipcRenderer.on(AF.fill, (_e, req: FillRequest) => {
  const field = focused ?? (lastField?.isConnected ? lastField : null);
  const form = (field ? formForField(field)?.form : undefined) ?? findLoginForms(document)[0];
  if (!form) return;
  const done = fillForm(form, req);
  if (done.password) typedIn = form.kind === "signup" ? (form.fresh[0] ?? null) : form.current;
});

/** How many login forms show: the address bar's key. Reported on load and when the page changes. */
let formsTimer: ReturnType<typeof setTimeout> | null = null;
let lastCount = -1;
function reportForms(): void {
  formsTimer = null;
  const count = findLoginForms(document).length;
  if (count === lastCount) return;
  lastCount = count;
  ipcRenderer.send(AF.forms, count);
}
const scheduleForms = () => {
  formsTimer ??= setTimeout(reportForms, 500);
};
window.addEventListener("DOMContentLoaded", () => {
  scheduleForms();
  new MutationObserver(scheduleForms).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["type", "style", "class", "hidden"] });
});
