// Harness steps for a phone's split view and its tab switcher:
//   phone-split                     the app and the chat: which shows (split, app, chat), their heights, the saved share
//   drag-phone-split:<fraction>     drags the bar (from where it is) to that share of the height, with a finger's pointer events
//   switcher-cards                  the switcher's cards in order (key and name), the one in front marked with *
//   switcher-swipe:<n>              brings the n-th card (from 0) to the middle, as a swipe would
import { sleep, waitUntil } from "./dom";

const bar = () => document.querySelector<HTMLElement>("[data-phone-split]");

function phoneSplit(): string {
  const b = bar();
  if (!b) return "no split (no app open here)";
  const app = document.querySelector<HTMLElement>("[data-phone-app]");
  const height = (el: Element | null | undefined) => Math.round(el?.getBoundingClientRect().height ?? 0);
  const container = b.parentElement;
  const chat = container?.firstElementChild;
  return `split:${b.dataset.phoneSplit} app:${height(app)}px chat:${height(chat)}px of ${height(container)}px saved:${localStorage.getItem("w4.phoneSplit") ?? "default"}`;
}

async function dragPhoneSplit(f: number): Promise<string> {
  const b = bar();
  const container = b?.parentElement;
  if (!b || !container) return "not found: the split bar";
  const r = b.getBoundingClientRect();
  const c = container.getBoundingClientRect();
  const x = r.left + 24;
  const from = r.top + r.height / 2;
  const to = c.top + c.height * f;
  const opts = (y: number) => ({ clientX: x, clientY: y, bubbles: true, pointerId: 7, pointerType: "touch", button: 0, isPrimary: true });
  b.dispatchEvent(new PointerEvent("pointerdown", opts(from)));
  for (let i = 1; i <= 10; i++) {
    b.dispatchEvent(new PointerEvent("pointermove", opts(from + ((to - from) * i) / 10)));
    await sleep(16);
  }
  b.dispatchEvent(new PointerEvent("pointerup", opts(to)));
  await sleep(250);
  return phoneSplit();
}

const cards = () => [...document.querySelectorAll<HTMLElement>("[data-tab-card]")];

async function switcherCards(): Promise<string> {
  if (!(await waitUntil(() => cards().length > 0, 10_000))) return "not found: switcher cards";
  return cards()
    .map((c) => `${c.hasAttribute("data-front") ? "*" : ""}${c.querySelector("span.truncate")?.textContent ?? "?"}`)
    .join(" | ");
}

async function switcherSwipe(n: number): Promise<string> {
  const card = cards()[n];
  if (!card) return `not found: card ${n}`;
  card.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
  await sleep(400);
  return switcherCards();
}

export async function phoneStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "phone-split":
      return phoneSplit();
    case "drag-phone-split":
      return dragPhoneSplit(Number(arg));
    case "switcher-cards":
      return switcherCards();
    case "switcher-swipe":
      return switcherSwipe(Number(arg));
    default:
      return null;
  }
}
