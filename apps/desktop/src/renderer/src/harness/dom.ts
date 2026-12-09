// DOM helpers for the screenshot harness: find by visible text / label, type into React inputs.
import { deadInWindow } from "./app-region";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitUntil(check: () => boolean, timeout = 20_000): Promise<boolean> {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (check()) return true;
    await sleep(100);
  }
  return false;
}

function visible(el: Element): boolean {
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function findClickable(text: string, root: ParentNode = document): HTMLElement | null {
  const needle = text.toLowerCase();
  const all = [...root.querySelectorAll<HTMLElement>("button, a, [role='button'], [role='option'], [role='menuitem'], [role='radio'], label")];
  const exact = all.find((el) => visible(el) && el.textContent?.trim().toLowerCase() === needle);
  return (
    exact ??
    all.find((el) => visible(el) && (el.textContent?.toLowerCase().includes(needle) || el.getAttribute("aria-label")?.toLowerCase() === needle)) ??
    null
  );
}

/** Clicks by visible text; `scope` (a CSS selector) limits the search, e.g. to the open dialog. */
export async function click(text: string, scope?: string): Promise<string> {
  // The last match is the topmost (e.g. a dialog opened over another one).
  const root = () => (scope ? ([...document.querySelectorAll(scope)].at(-1) ?? null) : document);
  const find = () => {
    const r = root();
    return r ? findClickable(text, r) : null;
  };
  const ok = await waitUntil(() => {
    const el = find();
    return Boolean(el && !(el as HTMLButtonElement).disabled);
  }, 30_000);
  const el = find();
  if (!ok || !el) return `not found: ${text}`;
  const dead = deadInWindow(el, `"${text}"`);
  if (dead) return dead;
  el.click();
  return "ok";
}

export async function type(label: string, value: string): Promise<string> {
  const find = () =>
    [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].find(
      (el) => visible(el) && (el.getAttribute("aria-label") === label || el.getAttribute("placeholder") === label || el.name === label),
    );
  await waitUntil(() => Boolean(find()), 15_000);
  const el = find();
  if (!el) return `no input: ${label}`;
  el.focus();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return "ok";
}

/** Picks the option whose text contains `optionText` in the <select> labelled `label`. */
export async function select(label: string, optionText: string): Promise<string> {
  const find = () => [...document.querySelectorAll<HTMLSelectElement>("select")].find((el) => el.getAttribute("aria-label") === label);
  const needle = optionText.toLowerCase();
  // An exact match wins ("5" is the option "5", not "5.5 — newest").
  const option = () => {
    const options = [...(find()?.options ?? [])];
    return options.find((o) => o.textContent?.trim().toLowerCase() === needle) ?? options.find((o) => o.textContent?.toLowerCase().includes(needle));
  };
  await waitUntil(() => Boolean(option()), 15_000);
  const el = find();
  const opt = option();
  if (!el || !opt) return `no option "${optionText}" in ${label}: ${[...(el?.options ?? [])].map((o) => o.textContent).join(" | ")}`;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(el, opt.value);
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return `ok (${opt.textContent})`;
}

export async function waitText(text: string, timeout = 150_000): Promise<string> {
  const needle = text.toLowerCase();
  const ok = await waitUntil(() => document.body.innerText.toLowerCase().includes(needle), timeout);
  return ok ? "ok" : `timeout waiting for "${text}"`;
}

/** A key on what has focus. "Meta+ArrowUp", "Ctrl+ArrowUp": with those modifiers; one character: with ⌘. */
export function press(chord: string): string {
  const parts = chord.length > 1 ? chord.split("+") : [chord];
  const key = parts.pop() ?? chord;
  const mods = new Set(parts.map((m) => m.toLowerCase()));
  const target = document.activeElement ?? document.body;
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, metaKey: mods.has("meta") || key.length === 1, ctrlKey: mods.has("ctrl"), shiftKey: mods.has("shift"), altKey: mods.has("alt") }));
  return "ok";
}

/** Pastes a code into the focused 6-digit code input (exercises the paste path). */
export async function pasteCode(code: string): Promise<string> {
  await waitUntil(() => Boolean(document.querySelector("input[aria-label='Digit 1']")), 15_000);
  const first = document.querySelector<HTMLInputElement>("input[aria-label='Digit 1']");
  if (!first) return "no code input";
  first.focus();
  const dt = new DataTransfer();
  dt.setData("text", code);
  first.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  return "ok";
}
