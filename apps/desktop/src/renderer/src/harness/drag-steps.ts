// Harness steps for dragging in the sidebar: the mouse on the Mac, a finger on a
// phone (press and hold, then move), like a person would.
//   drag:<what>=><where>
//     what:  <conversation name> | folder:<folder name> | site:<page title>
//     where: <conversation name>:before|after     next to it (in Pinned or a folder)
//            folder:<folder name>                 onto a folder's name
//            folder:<folder name>:before|after    next to a folder (in Pinned, or among the others)
//            site:<page title>:before|after       next to a pinned website
//            fav:<name or page title>:before|after  next to a favorite (its left or right half)
//            zone:favorites | zone:pinned | zone:recent   Favorites, Pinned (its end), Recent
//     (what can also be fav:<name or page title>: a favorite's tile)
//   Fails if nothing was there to drop on, if the drag also opened the row, or
//   (a finger) if the list could still scroll under it.
//   drag-hold:<what>=><where>  the same, but it doesn't let go (for a screenshot); drag-release lets go
//   pinned-order / wait-pinned:<a+[Folder]+site:Title>   what's in Pinned, in order
//   recent-order / wait-recent:<a+site:Title>   what's in Recent, in order
//   favorites-order / wait-favorites:<a+site:Title>   what's in Favorites, in order
//   wait-unread:<name>   until that conversation has unread messages: "ok (<n> unread)"
//   wait-recent-sorted   until Recent is by latest activity again (no order of your own)
//   centered:<css>       the element sits in the middle of its <header> (within 24 px)
import { sitePinKey } from "@/core/pinned-order";
import { recentEntries } from "@/core/recent-order";
import { buildSections } from "@/core/room-model";
import { isPhone } from "@/hooks/usePhone";
import { useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useRooms } from "@/stores/rooms";
import { useSidebarDrag } from "@/stores/sidebar-drag";
import { useUi } from "@/stores/ui";
import { sleep, waitUntil } from "./dom";

type Point = { x: number; y: number };
const roomId = (name: string) => Object.values(useRooms.getState().rooms).find((r) => r.name === name)?.roomId;
const folderId = (name: string) => useRooms.getState().sidebar.folders.find((f) => f.name === name)?.id;
const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const rowOf = (id: string) => q(`[data-drop="room"][data-room="${CSS.escape(id)}"]`);
const headerOf = (id: string) => q(`[data-drop="folder"][data-folder="${CSS.escape(id)}"]`);

const siteRow = (title: string) => {
  const tab = useOldWeb.getState().tabs.find((t) => t.title === title);
  return tab ? q(`[data-drop="site"][data-pin-key="${CSS.escape(sitePinKey(tab))}"]`) ?? [...document.querySelectorAll<HTMLElement>('[data-drop="site"]')].find((el) => el.textContent?.includes(title)) ?? null : null;
};

/** An app tab's key ("app:<eventId>") as app:<its title>. */
const appName = (key: string) => `app:${useRooms.getState().sidebar.apps?.find((a) => `app:${a.eventId}` === key)?.title ?? key}`;

/** A favorite's tile: a conversation by its name, a website by its page title. */
function favTile(name: string): HTMLElement | null {
  const tab = useOldWeb.getState().tabs.find((t) => t.title === name);
  const key = roomId(name) ?? (tab ? sitePinKey(tab) : undefined);
  return key ? q(`[data-fav-key="${CSS.escape(key)}"]`) : null;
}

function source(what: string): HTMLElement | null {
  if (what.startsWith("fav:")) return favTile(what.slice(4))?.querySelector("button") ?? null;
  if (what.startsWith("site:")) return (siteRow(what.slice(5))?.querySelector(":scope > button") as HTMLElement | null) ?? null;
  if (what.startsWith("folder:")) {
    const id = folderId(what.slice(7));
    return id ? (headerOf(id)?.querySelector("button") ?? null) : null;
  }
  const id = roomId(what);
  return id ? (rowOf(id)?.querySelector(":scope > button") as HTMLElement | null) : null;
}

const at = (el: HTMLElement, part: number): Point => {
  const r = el.getBoundingClientRect();
  return { x: r.left + Math.min(60, r.width / 2), y: r.top + r.height * part };
};

function destination(where: string): Point | string {
  const side = where.match(/^(.*):(before|after)$/);
  const [name, part] = side ? [side[1] ?? "", side[2] === "before" ? 0.25 : 0.75] : [where, 0.5];
  if (name.startsWith("zone:")) {
    const zone = q(`[data-drop="zone"][data-zone="${name.slice(5)}"]`);
    if (!zone) return `not found: ${name}`;
    const r = zone.getBoundingClientRect();
    // Pinned's end: below its last row (the gap above its divider line).
    return { x: r.left + r.width / 2, y: name === "zone:pinned" && r.height > 60 ? r.bottom - 3 : r.top + r.height / 2 };
  }
  if (name.startsWith("fav:")) {
    const tile = favTile(name.slice(4));
    if (!tile) return `not found: ${name}`;
    const r = tile.getBoundingClientRect();
    return { x: r.left + r.width * part, y: r.top + r.height / 2 };
  }
  if (name.startsWith("site:")) {
    const row = siteRow(name.slice(5));
    return row ? at(row, part) : `not found: ${name}`;
  }
  if (name.startsWith("folder:")) {
    const id = folderId(name.slice(7));
    const header = id ? headerOf(id) : null;
    return header ? at(header, part) : `not found: ${name}`;
  }
  const id = roomId(name);
  const row = id ? rowOf(id) : null;
  return row ? at(row, part) : `not found: ${name}`;
}

const path = (from: Point, to: Point, steps = 8): Point[] => Array.from({ length: steps }, (_, i) => ({ x: from.x + ((to.x - from.x) * (i + 1)) / steps, y: from.y + ((to.y - from.y) * (i + 1)) / steps }));
const describe = () => JSON.stringify(useSidebarDrag.getState().target);

/** Where to go, worked out once the drag has started (it shows drop hints, which move things). */
type Where = () => Point | string;

/** A drag held for a screenshot: letting go of it. */
let held: (() => Promise<string>) | null = null;
const hold = (letGo: () => Promise<string>, hold: boolean, target: string) => {
  if (!hold) return letGo();
  held = letGo;
  return Promise.resolve(target);
};

async function withMouse(el: HTMLElement, from: Point, where: Where, keep = false): Promise<string> {
  const ev = (type: string, p: Point) => new PointerEvent(type, { pointerType: "mouse", button: 0, buttons: 1, clientX: p.x, clientY: p.y, bubbles: true });
  el.dispatchEvent(ev("pointerdown", from));
  const nudge = { x: from.x, y: from.y + 12 };
  window.dispatchEvent(ev("pointermove", nudge));
  await sleep(80);
  const to = where();
  if (typeof to === "string") {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    window.dispatchEvent(ev("pointerup", nudge));
    return to;
  }
  for (const p of path(nudge, to)) {
    window.dispatchEvent(ev("pointermove", p));
    await sleep(25);
  }
  await sleep(80);
  const target = describe();
  return hold(
    async () => {
      window.dispatchEvent(ev("pointerup", to));
      // What the browser does next: a click on the row it started on.
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: from.x, clientY: from.y }));
      return target;
    },
    keep,
    target,
  );
}

async function withFinger(el: HTMLElement, from: Point, where: Where, keep = false): Promise<string> {
  const touch = (p: Point) => new Touch({ identifier: 11, target: el, clientX: p.x, clientY: p.y });
  const ev = (type: string, p: Point, down = true) =>
    new TouchEvent(type, { touches: down ? [touch(p)] : [], targetTouches: down ? [touch(p)] : [], changedTouches: [touch(p)], bubbles: true, cancelable: true });
  el.dispatchEvent(ev("touchstart", from));
  await sleep(600);
  if (!q("[role='menu']")) return "failed: holding it didn't open its menu";
  let scrolls = false;
  const moveTo = (p: Point) => {
    const move = ev("touchmove", p);
    el.dispatchEvent(move);
    if (!move.defaultPrevented) scrolls = true;
  };
  const nudge = { x: from.x, y: from.y + 14 };
  moveTo(nudge);
  await sleep(80);
  if (q("[role='menu']")) return "failed: the menu stayed open while dragging";
  const to = where();
  if (typeof to === "string") {
    el.dispatchEvent(ev("touchcancel", nudge, false));
    return to;
  }
  for (const p of path(nudge, to)) {
    moveTo(p);
    await sleep(30);
  }
  await sleep(80);
  const target = describe();
  if (scrolls) return "failed: the list could scroll under the finger";
  return hold(
    async () => {
      const end = ev("touchend", to, false);
      el.dispatchEvent(end);
      return end.defaultPrevented ? target : "failed: lifting the finger was also a tap";
    },
    keep,
    target,
  );
}

async function drag(arg: string, keep = false): Promise<string> {
  const split = arg.indexOf("=>");
  const [what, where] = [arg.slice(0, split), arg.slice(split + 2)];
  const el = source(what);
  if (!el) return `not found: ${what}`;
  el.scrollIntoView({ block: "nearest" });
  await sleep(120);
  const view = JSON.stringify(useUi.getState().view);
  const r = el.getBoundingClientRect();
  const from = { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 };
  let to: Point | string = "";
  const find = () => (to = destination(where));
  const target = isPhone() ? await withFinger(el, from, find, keep) : await withMouse(el, from, find, keep);
  if (target.startsWith("failed") || target.startsWith("not found")) return target;
  if (target === "null" && typeof to !== "string") {
    const p: Point = to;
    return `failed: nothing to drop on at ${Math.round(p.x)},${Math.round(p.y)} (${document.elementFromPoint(p.x, p.y)?.outerHTML.slice(0, 90)})`;
  }
  if (keep) return `held (${target})`;
  await sleep(150);
  if (JSON.stringify(useUi.getState().view) !== view) return "failed: the drag also opened it";
  return `ok (${target})`;
}

async function release(): Promise<string> {
  const letGo = held;
  held = null;
  if (!letGo) return "failed: no drag is held";
  const view = JSON.stringify(useUi.getState().view);
  const target = await letGo();
  if (target.startsWith("failed")) return target;
  await sleep(150);
  return JSON.stringify(useUi.getState().view) !== view ? "failed: the drag also opened it" : `ok (${target})`;
}

/** What's in Pinned, top to bottom: conversations by name, [folders], site:websites. */
function pinnedOrder(): string {
  const zone = q('[data-drop="zone"][data-zone="pinned"]');
  if (!zone) return "none";
  const { rooms, sidebar } = useRooms.getState();
  const tabs = useOldWeb.getState().tabs;
  const name = (key: string) => {
    if (key.startsWith("folder:")) return `[${sidebar.folders.find((f) => `folder:${f.id}` === key)?.name ?? key}]`;
    if (key.startsWith("site:")) return `site:${tabs.find((t) => sitePinKey(t) === key)?.title ?? key}`;
    if (key.startsWith("app:")) return appName(key);
    return rooms[key]?.name ?? key;
  };
  const keys = [...zone.querySelectorAll<HTMLElement>("[data-pin-key]")].map((el) => el.dataset.pinKey ?? "");
  return keys.map(name).join("+") || "none";
}

/** What's in Favorites, in order: conversations by name, site:websites. */
function favoritesOrder(): string {
  const { rooms } = useRooms.getState();
  const tabs = useOldWeb.getState().tabs;
  const name = (key: string) =>
    key.startsWith("site:") ? `site:${tabs.find((t) => sitePinKey(t) === key)?.title ?? key}` : key.startsWith("app:") ? appName(key) : (rooms[key]?.name ?? key);
  return [...document.querySelectorAll<HTMLElement>("[data-fav-key]")].map((el) => name(el.dataset.favKey ?? "")).join("+") || "none";
}

/** What's in Recent, top to bottom: conversations by name, site:websites. */
function recentOrder(): string {
  const zone = q('[data-drop="zone"][data-zone="recent"]');
  if (!zone) return "none";
  const { rooms } = useRooms.getState();
  const tabs = useOldWeb.getState().tabs;
  const name = (key: string) =>
    key.startsWith("tab:") ? `site:${tabs.find((t) => `tab:${t.id}` === key)?.title ?? key}` : key.startsWith("app:") ? appName(key) : (rooms[key]?.name ?? key);
  return [...zone.querySelectorAll<HTMLElement>("[data-recent-key]")].map((el) => name(el.dataset.recentKey ?? "")).join("+") || "none";
}

function recentSorted(): boolean {
  const { rooms, sidebar } = useRooms.getState();
  const workspace = useUi.getState().workspace;
  if (sidebar.recent?.length) return false;
  const loose = buildSections(Object.values(rooms), sidebar, workspace).recent;
  const tabs = useOldWeb.getState().tabs.filter((t) => t.workspace === workspace && !t.pinned);
  const zone = q('[data-drop="zone"][data-zone="recent"]');
  const shown = zone ? [...zone.querySelectorAll<HTMLElement>("[data-recent-key]")].map((el) => el.dataset.recentKey ?? "") : [];
  return shown.join("|") === recentEntries(loose, tabs, undefined).map((e) => e.key).join("|");
}

function centered(sel: string): string {
  const el = q(sel);
  const header = el?.closest("header");
  if (!el || !header) return `not found: ${sel} in a header`;
  const [a, b] = [el.getBoundingClientRect(), header.getBoundingClientRect()];
  const off = Math.round(a.left + a.width / 2 - (b.left + b.width / 2));
  return Math.abs(off) <= 24 ? `ok (${off}px off the middle)` : `failed: ${off}px off the middle of its header`;
}

export async function dragStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "drag":
      return drag(arg);
    case "drag-hold":
      return drag(arg, true);
    case "drag-release":
      return release();
    case "pinned-order":
      return pinnedOrder();
    case "recent-order":
      return recentOrder();
    case "favorites-order":
      return favoritesOrder();
    case "wait-unread": {
      const unread = () => useRooms.getState().rooms[roomId(arg) ?? ""]?.unread ?? 0;
      return (await waitUntil(() => unread() > 0, 180_000)) ? `ok (${unread()} unread)` : `timeout: ${arg} has nothing unread`;
    }
    case "wait-favorites": {
      const ok = await waitUntil(() => favoritesOrder() === arg, 60_000);
      return ok ? `ok (${favoritesOrder()})` : `timeout: Favorites shows ${favoritesOrder()}`;
    }
    case "wait-recent": {
      const ok = await waitUntil(() => recentOrder() === arg, 60_000);
      return ok ? `ok (${recentOrder()})` : `timeout: Recent shows ${recentOrder()}`;
    }
    case "wait-recent-sorted":
      return (await waitUntil(recentSorted, 30_000)) ? `ok (${recentOrder()})` : `timeout: Recent shows ${recentOrder()}`;
    case "centered":
      return centered(arg);
    case "wait-pinned": {
      const ok = await waitUntil(() => pinnedOrder() === arg, 60_000);
      return ok ? `ok (${pinnedOrder()})` : `timeout: Pinned shows ${pinnedOrder()}`;
    }
    default:
      return null;
  }
}
