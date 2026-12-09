// Harness steps for the composer's @ menu:
//   at-pick:<row text>            picks a row (people, apps, abilities): the menu picks on mousedown, not click
//   append:<field label>=<text>   types after what's in the field, e.g. after a pick
import { waitUntil } from "./dom";

async function atPick(text: string): Promise<string> {
  const needle = text.toLowerCase();
  const find = () => [...document.querySelectorAll<HTMLElement>("[role='listbox'] [role='option']")].find((el) => el.textContent?.toLowerCase().includes(needle));
  await waitUntil(() => Boolean(find()), 10_000);
  const el = find();
  if (!el) return `not found: @ menu row "${text}"`;
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  return "ok";
}

/** Types after what's already in a field (the caret ends up at the end, like typing). */
function append(label: string, text: string): string {
  const el = [...document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>("textarea, input")].find((e) => e.getAttribute("aria-label") === label || e.getAttribute("placeholder") === label);
  if (!el) return `no input: ${label}`;
  el.focus();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, el.value + text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return "ok";
}

export async function atMenuStep(verb: string, arg: string): Promise<string | null> {
  if (verb === "at-pick") return atPick(arg);
  if (verb === "append") {
    const [label = "", ...rest] = arg.split("=");
    return append(label, rest.join("="));
  }
  return null;
}
