// Right-click inside a website (a tab, or a room layout's website area): what a
// browser offers there. Back, Forward, Reload; for a link, an image or selected
// text what you'd do with it; in a field, cut / copy / paste.
import { clipboard, Menu, type BrowserWindow, type MenuItemConstructorOptions, type WebContents } from "electron";
import { isWebUrl } from "../security";

export interface PageMenuOptions {
  win: BrowserWindow;
  /** Opens a page in a new tab (in the page's profile). */
  openTab: (url: string) => void;
  /** A followed (locked) area: you don't navigate it yourself. */
  locked?: () => boolean;
  dev?: boolean;
}

const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
const short = (s: string) => (s.length > 32 ? `${s.slice(0, 30)}…` : s);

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
    items.push({ role: "copy" }, { label: `Search Google for “${short(text)}”`, click: () => o.openTab(google(text)) }, { type: "separator" });
  }
  items.push(
    { label: "Back", enabled: !locked && nav.canGoBack(), click: () => nav.goBack() },
    { label: "Forward", enabled: !locked && nav.canGoForward(), click: () => nav.goForward() },
    { label: "Reload", click: () => wc.reload() },
    { type: "separator" },
    { label: "Copy Page Address", click: () => clipboard.writeText(wc.getURL()) },
    ...(o.dev ? ([{ type: "separator" }, { label: "Inspect Element", click: () => wc.inspectElement(params.x, params.y) }] as MenuItemConstructorOptions[]) : []),
  );
  return items;
}

/** Shows that menu on right-click in `wc`. */
export function attachPageMenu(wc: WebContents, o: PageMenuOptions): void {
  wc.on("context-menu", (_e, params) => {
    if (o.win.isDestroyed()) return;
    Menu.buildFromTemplate(pageMenu(wc, params, o)).popup({ window: o.win });
  });
}
