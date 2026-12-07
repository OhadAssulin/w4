// Finding login forms in a page, for autofill. Runs inside the page (the
// desktop's isolated-world preload, later the phones' injected script).
//  - Password fields: visible <input type=password>, and ones that were (a
//    "show password" button turns them into text fields).
//  - A form is a sign-up / change form if a field says autocomplete="new-password"
//    or it has two password fields; otherwise it's a sign-in form.
//  - Its username: autocomplete="username"/"email" before the password field,
//    else a username-looking field before it, else the nearest text field before it.
//  - Username first (Google, Microsoft): a username-looking field alone, no
//    password field yet: a "username" form.

export type FormKind = "signin" | "signup" | "username";
export type FieldRole = "username" | "password" | "new-password";

export interface LoginForm {
  /** The <form>, or the nearest element around the fields. */
  container: Element;
  kind: FormKind;
  username: HTMLInputElement | null;
  /** Sign-in: the password. Sign-up / change: the current password, if the form asks for it. */
  current: HTMLInputElement | null;
  /** Sign-up / change: the new password and its confirmation. */
  fresh: HTMLInputElement[];
}

const wasPassword = new WeakSet<HTMLInputElement>();
const TEXTY = new Set(["", "text", "email", "tel"]);
const USERNAME_HINT = /user|e-?mail|login|account|ident|phone|handle/i;

export function isVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const check = (el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility;
  if (check) return check.call(el, { opacityProperty: true, visibilityProperty: true });
  const s = getComputedStyle(el);
  return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
}

export function isPasswordField(el: unknown): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.type === "password") wasPassword.add(el);
  return el.type === "password" || (wasPassword.has(el) && el.type === "text");
}

const isTexty = (el: HTMLInputElement) => TEXTY.has(el.type) && !el.readOnly && !el.disabled && !isPasswordField(el);
const autocomplete = (el: HTMLInputElement) => (el.getAttribute("autocomplete") ?? "").toLowerCase();
const hints = (el: HTMLInputElement) => [el.name, el.id, el.placeholder, el.getAttribute("aria-label") ?? ""].join(" ");
const looksLikeUsername = (el: HTMLInputElement) => /\b(username|email)\b/.test(autocomplete(el)) || el.type === "email" || USERNAME_HINT.test(hints(el));

/** Every <input> in the page, open shadow roots included. */
export function allInputs(root: Document | ShadowRoot = document): HTMLInputElement[] {
  const out = [...root.querySelectorAll("input")];
  for (const el of root.querySelectorAll("*")) if (el.shadowRoot) out.push(...allInputs(el.shadowRoot));
  return out;
}

/** The form around a field: its <form>, else the nearest ancestor with other fields or a button in it. */
function containerOf(field: HTMLInputElement): Element {
  if (field.form) return field.form;
  let el: Element | null = field.parentElement;
  for (let depth = 0; el && depth < 8; depth++, el = el.parentElement) {
    const inputs = [...el.querySelectorAll("input")].filter((i) => i !== field && isVisible(i) && (isTexty(i) || isPasswordField(i)));
    if (inputs.length > 0 || el.querySelector("button, [type=submit], [role=button]")) return el;
  }
  return field.ownerDocument.body;
}

const inside = (container: Element, inputs: HTMLInputElement[]) => inputs.filter((i) => container.contains(i) || containerOf(i) === container);
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

function usernameFor(container: Element, first: HTMLInputElement, inputs: HTMLInputElement[]): HTMLInputElement | null {
  const candidates = inside(container, inputs).filter((i) => isTexty(i) && isVisible(i) && before(i, first));
  return (
    candidates.find((i) => /\b(username|email)\b/.test(autocomplete(i))) ??
    candidates.findLast(looksLikeUsername) ??
    candidates.at(-1) ??
    null
  );
}

function formAround(container: Element, inputs: HTMLInputElement[]): LoginForm | null {
  const passwords = inside(container, inputs).filter((i) => isPasswordField(i) && isVisible(i));
  const first = passwords[0];
  if (!first) return null;
  const username = usernameFor(container, first, inputs);
  const signup = passwords.length >= 2 || passwords.some((p) => autocomplete(p).includes("new-password"));
  if (!signup) return { container, kind: "signin", username, current: first, fresh: [] };
  const current = passwords.find((p) => autocomplete(p).includes("current-password")) ?? null;
  return { container, kind: "signup", username, current, fresh: passwords.filter((p) => p !== current) };
}

/** The login forms showing in the page now. */
export function findLoginForms(doc: Document = document): LoginForm[] {
  const inputs = allInputs(doc);
  const seen = new Set<Element>();
  const forms: LoginForm[] = [];
  for (const pw of inputs) {
    if (!isPasswordField(pw) || !isVisible(pw)) continue;
    const container = containerOf(pw);
    if (seen.has(container)) continue;
    seen.add(container);
    const form = formAround(container, inputs);
    if (form) forms.push(form);
  }
  return forms;
}

/** The login form a field belongs to, and what the field is in it (null: not a login field). */
export function formForField(field: HTMLInputElement): { form: LoginForm; role: FieldRole } | null {
  const inputs = allInputs(field.ownerDocument);
  const container = containerOf(field);
  const form = formAround(container, inputs);
  if (form) {
    if (field === form.username) return { form, role: "username" };
    if (field === form.current) return { form, role: "password" };
    if (form.fresh.includes(field)) return { form, role: "new-password" };
    return null;
  }
  // Username first: one username-looking field, no password field (yet).
  if (!isTexty(field) || !looksLikeUsername(field)) return null;
  const texty = inside(container, inputs).filter((i) => isTexty(i) && isVisible(i));
  if (texty.length > 2) return null;
  return { form: { container, kind: "username", username: field, current: null, fresh: [] }, role: "username" };
}

/** What the form holds now: the username, and the password it would save (the new one on sign-up forms). */
export function formValues(form: LoginForm): { username: string; password: string } {
  const fresh = form.fresh.find((f) => f.value) ?? null;
  const password = (form.kind === "signup" ? fresh?.value : form.current?.value) ?? "";
  return { username: form.username?.value.trim() ?? "", password };
}
