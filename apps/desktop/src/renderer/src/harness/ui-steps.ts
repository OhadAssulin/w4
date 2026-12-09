// Harness steps for themes, WhatsApp-style reactions and the split divider.
//   theme:<new|dark|classic>  react:<message text>=<emoji>  reactions:<message text>
//   reactors:<message text> (opens the who-reacted list)  msg-press:<message text> (a finger held on it: the phone's long-press sheet)
//   drag-split:<x px from the conversation's left edge>  split-width  split-key:<key>  split-reset
//   context:<text> (right-click, e.g. a site tab's menu)
//   msg-context:<message text> (right-click a message)  msg-more:<message text> (its hover "More actions")
import { setTheme, type ThemeId } from "@/core/theme";
import type { TimelineItem } from "@/core/types";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { findClickable, sleep, waitUntil } from "./dom";
import { deadInWindow, regionAt } from "./app-region";
import { atMenuStep } from "./at-menu-steps";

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

/** A finger held on a message (or an app card) for its long-press sheet, as on a phone. */
async function messagePress(text: string): Promise<string> {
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

async function reactions(text: string): Promise<string> {
  await sleep(200);
  const item = messageWith(text);
  if (!item) return `not found: message "${text}"`;
  return `reactions:${JSON.stringify(item.reactions.map((r) => ({ key: r.key, count: r.count, mine: r.mine, by: r.by.map((b) => b.name) })))}`;
}

/** Puts a generated photo (800×600: sky, sun, a hill) into a file input, as if chosen in the file dialog. */
async function pickImage(selector: string): Promise<string> {
  const inputs = [...document.querySelectorAll<HTMLInputElement>(selector || "input[type=file]")];
  const input = inputs.at(-1);
  if (!input) return `not found: ${selector}`;
  const canvas = Object.assign(document.createElement("canvas"), { width: 800, height: 600 });
  const g = canvas.getContext("2d");
  if (!g) return "no canvas";
  const sky = g.createLinearGradient(0, 0, 0, 600);
  sky.addColorStop(0, "#7cc4f5");
  sky.addColorStop(1, "#f7d9a6");
  g.fillStyle = sky;
  g.fillRect(0, 0, 800, 600);
  g.fillStyle = "#f6b33c";
  g.beginPath();
  g.arc(560, 210, 90, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#4f9a5b";
  g.beginPath();
  g.ellipse(300, 640, 520, 260, 0, 0, Math.PI * 2);
  g.fill();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) return "no image";
  const dt = new DataTransfer();
  dt.items.add(new File([blob], "harness-photo.png", { type: "image/png" }));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return "ok";
}

async function openReactors(text: string): Promise<string> {
  const item = messageWith(text);
  const el = item && bubble(item.id);
  if (!item || !el) return `not found: message "${text}"`;
  if (!(await waitUntil(() => Boolean(el.querySelector("[aria-label$='See who reacted']")), 20_000))) return "not found: reaction pill";
  clickIn(el, "[aria-label$='See who reacted']");
  return "ok";
}

/** The last message on screen showing that text: in the conversation or an open thread. */
const shownWith = (text: string) => [...document.querySelectorAll<HTMLElement>("[data-event]")].findLast((el) => el.textContent?.includes(text));

function messageContext(text: string): string {
  const el = shownWith(text);
  if (!el) return `not found: message "${text}"`;
  const r = el.getBoundingClientRect();
  el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  return "ok";
}

function messageMore(text: string): string {
  const el = shownWith(text);
  if (!el) return `not found: message "${text}"`;
  return clickIn(el, "[aria-label='More actions']") ? "ok" : `not found: More actions on "${text}"`;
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

/** Drags the sidebar's edge so the sidebar is `width` px wide; returns the width it ended up. */
async function dragSidebar(width: number): Promise<string> {
  const sep = document.querySelector<HTMLElement>("[aria-label='Resize the sidebar']");
  const aside = document.querySelector<HTMLElement>("aside[aria-label='Conversations']");
  if (!sep || !aside) return "not found: sidebar edge";
  const r = sep.getBoundingClientRect();
  const left = aside.getBoundingClientRect().left;
  const opts = (cx: number) => ({ clientX: cx, clientY: r.top + r.height / 2, bubbles: true, pointerId: 1, button: 0, isPrimary: true });
  sep.dispatchEvent(new PointerEvent("pointerdown", opts(r.left + 4)));
  await sleep(50);
  for (let i = 1; i <= 8; i++) {
    window.dispatchEvent(new PointerEvent("pointermove", opts(r.left + ((left + width - r.left) * i) / 8)));
    await sleep(16);
  }
  window.dispatchEvent(new PointerEvent("pointerup", opts(left + width)));
  await sleep(100);
  return `sidebar:${Math.round(aside.getBoundingClientRect().width)}`;
}

export async function uiStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "mouse": {
      // mouse:<x>,<y>: the cursor moves there (e.g. to the window's left edge). As in the real
      // window, a drag region (-webkit-app-region: drag) gets no mouse events: the OS takes them.
      const [x = 0, y = 0] = arg.split(",").map(Number);
      const target = document.elementFromPoint(x, y) ?? document.body;
      if (regionAt(x, y) === "drag") return `failed: ${x},${y} is in a window drag region, which gets no mouse events in the real window`;
      target.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y }));
      return "ok";
    }
    case "press": {
      // press:<x>,<y>: a mouse press there, on whatever the page has at that point (an app's
      // frame only if it takes the mouse then). Says what it landed on.
      const [x = 0, y = 0] = arg.split(",").map(Number);
      const target = document.elementFromPoint(x, y) ?? document.body;
      for (const type of ["pointerdown", "mousedown"]) target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
      return `pressed ${target.tagName}`;
    }
    case "confirm":
      // confirm:yes / confirm:no: how the next "Are you sure?" (window.confirm) is answered.
      window.confirm = () => arg !== "no";
      return "ok";
    case "mouseleave": {
      // mouseleave:<css selector>: the cursor leaves that element, out of its right side.
      // mouseleave:<css selector>@x,y: the page says it left, with the cursor at x,y (e.g. still
      // over it, when a website's native view on top took the cursor).
      const [css = "", at] = arg.split("@");
      const el = document.querySelector(css);
      if (!el) return `not found: ${css}`;
      const r = el.getBoundingClientRect();
      const [x = r.right + 20, y = r.top + r.height / 2] = at ? at.split(",").map(Number) : [];
      el.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false, clientX: x, clientY: y }));
      return "ok";
    }
    case "box": {
      // box:<css selector>: where each match is and its colours, e.g. how close bubbles come to the column's sides.
      const all = [...document.querySelectorAll<HTMLElement>(arg)].filter((el) => el.getClientRects().length);
      return JSON.stringify(
        all.map((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), bg: cs.backgroundColor, color: cs.color };
        }),
      );
    }
    case "input-value": {
      // input-value:<label or placeholder>: what's in that field (e.g. a draft that came from another device).
      const el = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].find(
        (e) => e.getAttribute("aria-label") === arg || e.getAttribute("placeholder") === arg,
      );
      return el ? `value:${JSON.stringify(el.value)}` : `not found: ${arg}`;
    }
    case "wait-value": {
      // wait-value:<label or placeholder>=<text>: until that field holds the text.
      const at = arg.lastIndexOf("=");
      const [label, want] = [arg.slice(0, at), arg.slice(at + 1)];
      const field = () => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].find((e) => e.getAttribute("aria-label") === label || e.getAttribute("placeholder") === label);
      for (let i = 0; i < 240; i++) {
        if (field()?.value === want) return "ok";
        await sleep(250);
      }
      return `timeout: ${label} is ${JSON.stringify(field()?.value ?? null)}`;
    }
    case "context": {
      const el = findClickable(arg);
      if (!el) return `not found: ${arg}`;
      const dead = deadInWindow(el, `"${arg}"`);
      if (dead) return dead;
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
    case "pick-image":
      return pickImage(arg);
    case "drag-sidebar":
      return dragSidebar(Number(arg));
    case "msg-press":
      return messagePress(arg);
    case "msg-context":
      return messageContext(arg);
    case "msg-more":
      return messageMore(arg);
    default:
      return atMenuStep(verb, arg);
  }
}
