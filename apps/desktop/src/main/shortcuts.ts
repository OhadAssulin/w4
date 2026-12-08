// Your shortcuts (Settings → Shortcuts) in the main process. A website with the
// keyboard gets keys before the UI does, so they're caught here (in tabs and in
// room layouts' website areas) and the UI is told what to do; the View menu shows
// them. Esc in a website leaves W4's full screen, and only W4's: the page keeps it
// otherwise (it may be closing its own dialog), and the window keeps the full
// screen you put it in.
import type { BrowserWindow, Input, WebContents } from "electron";
import { IPC, type UiCommand } from "../shared/ipc";
import { AI_SHORTCUTS, defaultBindings, parseBindings, SHORTCUT_IDS, shortcutFor, type Bindings } from "../shared/shortcuts";

/** A website keeps App AI's keys: they act on conversations. */
const PAGE_SHORTCUTS = SHORTCUT_IDS.filter((id) => !AI_SHORTCUTS[id]);
import { immersiveOf } from "./immersive";

const mac = process.platform === "darwin";
let bindings: Bindings = defaultBindings(mac);
const listeners = new Set<(b: Bindings) => void>();

export const currentBindings = (): Bindings => bindings;

/** The UI's bindings (what's valid in them; the defaults for the rest). */
export function setBindings(raw: unknown): void {
  bindings = parseBindings(raw, mac);
  for (const fn of listeners) fn(bindings);
}

export function onBindingsChange(fn: (b: Bindings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function sendCommand(win: BrowserWindow, command: UiCommand): void {
  if (!win.isDestroyed()) win.webContents.send(IPC.uiCommand, command);
}

/** What a key pressed in a page means to W4, if anything. */
export function commandFor(input: Pick<Input, "type" | "key" | "code" | "meta" | "control" | "alt" | "shift">, fullScreen: boolean): UiCommand | null {
  if (input.type !== "keyDown") return null;
  if (input.key === "Escape" && !input.meta && !input.control && !input.alt && !input.shift) return fullScreen ? "exit-full-screen" : null;
  return shortcutFor(bindings, { code: input.code, meta: input.meta, ctrl: input.control, alt: input.alt, shift: input.shift }, PAGE_SHORTCUTS);
}

/** In a page's before-input-event: true if W4 took the key (the page doesn't get it). */
export function takeW4Key(win: BrowserWindow, event: Electron.Event, input: Input): boolean {
  const command = commandFor(input, immersiveOf(win).active);
  if (!command) return false;
  event.preventDefault();
  // Held down: once (it would flicker the bar), and the page still doesn't get it.
  if (!input.isAutoRepeat) sendCommand(win, command);
  return true;
}

/** Catches them in a page that has no key handling of its own (a website area). */
export function attachW4Keys(wc: WebContents, win: BrowserWindow): void {
  wc.on("before-input-event", (event, input) => void takeW4Key(win, event, input));
}
