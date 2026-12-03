// Harness steps for themes, WhatsApp-style reactions and the split divider.
//   theme:<new|dark|classic>  react:<message text>=<emoji>  reactions:<message text>
//   reactors:<message text> (opens the who-reacted list)  press:<message text> (phone long-press sheet)
//   drag-split:<x px from the conversation's left edge>  split-width  split-key:<key>  split-reset
//   context:<text> (right-click, e.g. a site tab's menu)
import { setTheme, type ThemeId } from "@/core/theme";
import type { TimelineItem } from "@/core/types";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { findClickable, waitUntil } from "./dom";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function messageWith(text: string): Extract<TimelineItem, { kind: "message" | "app" }> | undefined {
  const ui = useUi.getState();
  const items = useTimeline.getState().byRoom[ui.view.type === "room" ? ui.view.roomId : ""]?.items ?? [];
  return items.findLast(
    (i): i is Extract<TimelineItem, { kind: "message" | "app" }> =>
      (i.kind === "message" && i.body.includes(text)) || (i.kind === "app" && i.card.title.includes(text)),
  );
}

const bubble = (id: string) => document.querySelector<HTMLElement>(`[data-event="${CSS.escape(id)}"]`);

function clickIn(root: ParentNode, selector: string): boolean {
  const el = root.querySelector<HTMLElement>(selector);
  el?.click();
  return Boolean(el);
}

async function react(arg: string): Promise<string> {
  const [text = "", emoji = ""] = arg.split("=");
  const item = messageWith(text);
  const el = item && bubble(item.id);
  if (!item || !el) return `not found: message "${text}"`;
  if (!clickIn(el, "[aria-label='React']")) return "not found: React button";
  await sleep(150);
  if (!clickIn(document, `[role='toolbar'] [aria-label='React ${emoji}']`)) {
    clickIn(document, "[aria-label='More reactions']");
    await sleep(150);
    if (!clickIn(document, `[aria-label='All emoji'] [aria-label='React ${emoji}']`)) return `not found: emoji ${emoji}`;
  }
  return "ok";
}

async function reactions(text: string): Promise<string> {
  await sleep(200);
  const item = messageWith(text);
  if (!item) return `not found: message "${text}"`;
  return `reactions:${JSON.stringify(item.reactions.map((r) => ({ key: r.key, count: r.count, mine: r.mine, by: r.by.map((b) => b.name) })))}`;
}

async function openReactors(text: string): Promise<string> {
  const item = messageWith(text);
  const el = item && bubble(item.id);
  if (!item || !el) return `not found: message "${text}"`;
  if (!(await waitUntil(() => Boolean(el.querySelector("[aria-label$='See who reacted']")), 20_000))) return "not found: reaction pill";
  clickIn(el, "[aria-label$='See who reacted']");
  return "ok";
}

/** A long press on a phone, as touch events. */
async function longPress(text: string): Promise<string> {
  const item = messageWith(text);
  const el = item && bubble(item.id);
  if (!item || !el) return `not found: message "${text}"`;
  const r = el.getBoundingClientRect();
  const touch = new Touch({ identifier: 1, target: el, clientX: r.left + 20, clientY: r.top + 10 });
  el.dispatchEvent(new TouchEvent("touchstart", { touches: [touch], targetTouches: [touch], changedTouches: [touch], bubbles: true }));
  await sleep(600);
  el.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [touch], bubbles: true }));
  return document.querySelector("[aria-label='React'][role='toolbar']") ? "ok" : "not found: sheet";
}

const separator = () => document.querySelector<HTMLElement>("[role='separator'][aria-label='Resize chat and app']");

function splitWidth(): string {
  const sep = separator();
  const chat = sep?.previousElementSibling as HTMLElement | null;
  if (!sep || !chat) return "not found: split divider";
  return `split:${Math.round(chat.getBoundingClientRect().width)}px of ${Math.round(sep.parentElement?.getBoundingClientRect().width ?? 0)}px, saved ${localStorage.getItem("w4.chatWidth") ?? "default"}`;
}

/** Drags the divider with real pointer events (through the iframe cover). */
async function dragSplit(x: number): Promise<string> {
  const sep = separator();
  if (!sep) return "not found: split divider";
  const r = sep.getBoundingClientRect();
  const left = sep.parentElement?.getBoundingClientRect().left ?? 0;
  const opts = (cx: number) => ({ clientX: cx, clientY: r.top + r.height / 2, bubbles: true, pointerId: 1, button: 0, isPrimary: true });
  sep.dispatchEvent(new PointerEvent("pointerdown", opts(r.left + 3)));
  await sleep(50);
  const cover = document.querySelector(".cursor-col-resize.fixed") ? "cover shown" : "NO COVER";
  for (let i = 1; i <= 8; i++) {
    window.dispatchEvent(new PointerEvent("pointermove", opts(r.left + ((left + x - r.left) * i) / 8)));
    await sleep(16);
  }
  window.dispatchEvent(new PointerEvent("pointerup", opts(left + x)));
  await sleep(100);
  return `${cover}; ${splitWidth()}`;
}

export async function uiStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "context": {
      const el = findClickable(arg);
      if (!el) return `not found: ${arg}`;
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + r.height / 2 }));
      await sleep(100);
      return "ok";
    }
    case "drag-split":
      return dragSplit(Number(arg));
    case "split-width":
      return splitWidth();
    case "split-key": {
      separator()?.dispatchEvent(new KeyboardEvent("keydown", { key: arg, bubbles: true }));
      await sleep(50);
      return splitWidth();
    }
    case "split-reset": {
      separator()?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await sleep(50);
      return splitWidth();
    }
    case "theme":
      setTheme(arg as ThemeId);
      return "ok";
    case "react":
      return react(arg);
    case "reactions":
      return reactions(arg);
    case "reactors":
      return openReactors(arg);
    case "press":
      return longPress(arg);
    default:
      return null;
  }
}
