// Right-click inside a website (a tab, or a room layout's website area): what a
// browser offers there. Back, Forward, Reload; for a link, an image or selected
// text what you'd do with it; in a field, cut / copy / paste. And a browser's
// keys for history: ⌘← / ⌘→ on a Mac (Alt+← / Alt+→ elsewhere).
import { app, clipboard, Menu, type BrowserWindow, type MenuItemConstructorOptions, type WebContents } from "electron";
import { IPC } from "../../shared/ipc";
import { searchUrl } from "../../shared/search";
import { isWebUrl } from "../security";
import { runCommand } from "./page-nav";

export interface PageMenuOptions {
  win: BrowserWindow;
  /** Opens a page in a new tab (in the page's profile). */
  openTab: (url: string) => void;
  /** A followed (locked) area: you don't navigate it yourself. */
  locked?: () => boolean;
  /** Their address bar, shown or not (the UI's), and switching it. */
  addressBar?: { shown: () => boolean; toggle: () => void };
  dev?: boolean;
}

/** Websites and website areas show their address bar (yours, on this device: the UI says). */
let addressBarShown = true;
export function setAddressBarShown(shown: boolean): void {
  addressBarShown = shown;
}

/** A page's menu options in `win` (a tab's or a website area's): its address bar item, and Inspect Element in dev builds. */
export function pageMenuOptions(win: BrowserWindow, openTab: (url: string) => void, locked?: () => boolean): PageMenuOptions {
  return {
    win,
    openTab,
    locked,
    addressBar: { shown: () => addressBarShown, toggle: () => !win.isDestroyed() && win.webContents.send(IPC.oldWebAddressBarToggle) },
    dev: !app.isPackaged,
  };
}
const short = (s: string) => (s.length > 32 ? `${s.slice(0, 30)}…` : s);

/** App AI on a page's selection (main/index.ts sets it once App AI is up): asked at every right-click, so it follows the gate. */
export interface PageAi {
  canSummarize(): boolean;
  summarize(selection: { text: string; title: string; url: string }): void;
}
let pageAi: PageAi | null = null;
export function setPageAi(ai: PageAi | null): void {
  pageAi = ai;
}

/** The menu for a right-click at `params` (pure apart from what its items do). */
export function pageMenu(wc: WebContents, params: Electron.ContextMenuParams, o: PageMenuOptions): MenuItemConstructorOptions[] {
  const nav = wc.navigationHistory;
  const locked = o.locked?.() ?? false;
  const items: MenuItemConstructorOptions[] = [];
  const link = params.linkURL && isWebUrl(params.linkURL) ? params.linkURL : "";
  if (link) {
    items.push(
      { label: "Open Link in New Tab", click: () => o.openTab(link) },
      { label: "Copy Link Address", click: () => clipboard.writeText(link) },
      { type: "separator" },
    );
  }
  if (params.mediaType === "image" && params.srcURL) {
    const src = params.srcURL;
    items.push(
      ...(isWebUrl(src) ? [{ label: "Open Image in New Tab", click: () => o.openTab(src) }] : []),
      { label: "Copy Image", click: () => wc.copyImageAt(params.x, params.y) },
      { label: "Copy Image Address", click: () => clipboard.writeText(src) },
      { type: "separator" },
    );
  }
  if (params.isEditable) {
    items.push({ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }, { type: "separator" });
  } else if (params.selectionText.trim()) {
    const text = params.selectionText.trim();
    const ai = pageAi?.canSummarize() ? pageAi : null;
    items.push(
      { role: "copy" },
      ...(ai ? [{ label: `Summarize “${short(text)}”`, click: () => ai.summarize({ text, title: wc.getTitle(), url: wc.getURL() }) }] : []),
      { label: `Search Google for “${short(text)}”`, click: () => o.openTab(searchUrl(text)) },
      { type: "separator" },
    );
  }
  items.push(
    { label: "Back", enabled: !locked && nav.canGoBack(), click: () => nav.goBack() },
    { label: "Forward", enabled: !locked && nav.canGoForward(), click: () => nav.goForward() },
    { label: "Reload", click: () => wc.reload() },
    { type: "separator" },
    { label: "Copy Page Address", click: () => clipboard.writeText(wc.getURL()) },
    ...(o.addressBar ? [{ label: o.addressBar.shown() ? "Hide Address Bar" : "Show Address Bar", click: o.addressBar.toggle }] : []),
    ...(o.dev ? ([{ type: "separator" }, { label: "Inspect Element", click: () => wc.inspectElement(params.x, params.y) }] as MenuItemConstructorOptions[]) : []),
  );
  return items;
}

/** Shows that menu on right-click in `wc` (until the returned function stops it: a popup made a tab gets the tab's). */
export function attachPageMenu(wc: WebContents, o: PageMenuOptions): () => void {
  const onMenu = (_e: Electron.Event, params: Electron.ContextMenuParams) => {
    if (o.win.isDestroyed()) return;
    Menu.buildFromTemplate(pageMenu(wc, params, o)).popup({ window: o.win });
  };
  wc.on("context-menu", onMenu);
  return () => void wc.off("context-menu", onMenu);
}

/** Is a text field (or other editable thing) focused in the page? There ⌘← and ⌘→ move the caret. */
const EDITING = `(() => { const a = document.activeElement; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); })()`;

/** ⌘← / ⌘→ (Alt+← / Alt+→ off a Mac) go back and forward, except while typing in a field (until the returned function stops them). */
export function attachHistoryKeys(wc: WebContents, locked?: () => boolean): () => void {
  const mac = process.platform === "darwin";
  const onKey = (_e: Electron.Event, input: Electron.Input) => {
    if (input.type !== "keyDown" || (input.key !== "ArrowLeft" && input.key !== "ArrowRight") || input.shift) return;
    const chord = mac ? input.meta && !input.alt && !input.control : input.alt && !input.meta && !input.control;
    if (!chord || locked?.()) return;
    const cmd = input.key === "ArrowLeft" ? "back" : "forward";
    void wc
      .executeJavaScript(EDITING, true)
      .then((editing: boolean) => {
        if (!editing) runCommand(wc, cmd);
      })
      .catch(() => undefined);
  };
  wc.on("before-input-event", onKey);
  return () => void wc.off("before-input-event", onKey);
}
