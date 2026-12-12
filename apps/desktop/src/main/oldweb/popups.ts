// Websites' own windows. Where other browsers open a new window (window.open with a
// size or "popup", a shift-click), W4 shows the page in a popup over everything: a
// large card the UI draws (back, forward, reload, the address, its icons), the page
// inside it. Its icons make it a tab: the same page, nothing reloads, so the site
// that opened it can still reach it (a sign-in popup reports back). The page can
// close itself (a sign-in that's done) and open popups of its own (shown over it).
// Links to a new tab stay what they were: a tab (tabs.ts). Links in messages and
// agents' apps open in a popup first too (openUrl).
import { WebContentsView, type BrowserWindow, type WebContents } from "electron";
import type { OldWebCommand, Rect } from "../../shared/ipc";
import { POPUPS, type WebPopup } from "../../shared/popups";
import { isWebUrl } from "../security";
import { attachHistoryKeys, attachPageMenu, pageMenuOptions } from "./context-menu";
import { recordTitle, recordVisit } from "./history";
import { loadPage, runCommand } from "./page-nav";
import { pagePreferences, placeView, webPreferences } from "./web-pages";

/** The card's corners (CSS px, as the UI draws them): the page's bottom ones follow them. */
const RADIUS = 12;

/**
 * A tab's settings, but never offscreen (the screenshot harness's): Electron gives an
 * offscreen page that window.open made no size in a view (0×0). The harness's hidden
 * window paints them anyway (paintWhenInitiallyHidden).
 */
const popupPreferences = (): Electron.WebPreferences => ({ ...pagePreferences(), offscreen: false });

interface Popup {
  id: number;
  view: WebContentsView;
  workspace: string;
  /** What it was opened for (until its page has an address of its own). */
  requested: string;
  /** The page's favicon (its address), for the tab it may become. */
  favicon: string | null;
  /** Its menu and keys: as a tab it gets the tab's. */
  detach: (() => void)[];
  /** It has been on screen (it got the keyboard then, as a new window does). */
  shown: boolean;
}

/** A popup made a tab: its page, its profile, its favicon's address. */
export type MakeTab = (view: WebContentsView, workspace: string, favicon: string | null) => void;

export class Popups {
  /** Open popups, oldest first: the newest shows (a popup's own popup is over it). */
  private stack: Popup[] = [];
  private bounds: Rect | null = null;
  private nextId = 1;

  constructor(
    private win: BrowserWindow,
    private openTab: (url: string, workspace: string) => void,
    private makeTab: MakeTab,
  ) {}

  /**
   * A page's new windows (its setWindowOpenHandler), for a page in `workspace`: a popup
   * where other browsers open a window; anything else (a link to a new tab) goes to `elsewhere`.
   */
  handler(workspace: string, elsewhere: (url: string) => void): (d: Electron.HandlerDetails) => Electron.WindowOpenHandlerResponse {
    return ({ url, disposition }) => {
      if (disposition !== "new-window") {
        if (isWebUrl(url)) elsewhere(url);
        return { action: "deny" };
      }
      // window.open("", …) starts blank, then the site sends it somewhere.
      if (!isWebUrl(url) && url !== "about:blank") return { action: "deny" };
      return {
        action: "allow",
        // Closing the page that opened it doesn't close it (as in browsers), and it may become a tab.
        outlivesOpener: true,
        // A tab's settings (its session is its opener's).
        overrideBrowserWindowOptions: { webPreferences: popupPreferences() },
        createWindow: (options) => this.open((options as { webContents?: WebContents }).webContents, url, workspace),
      };
    };
  }

  /** A link W4 opens in a popup of its own (in a message or an agent's app): W4 loads the page. */
  openUrl(url: string, workspace: string): void {
    if (isWebUrl(url)) this.open(undefined, url, workspace);
  }

  /** Shows the page Chromium made for it (it keeps its opener), or, for a shift-click, one W4 loads. */
  private open(guest: WebContents | undefined, url: string, workspace: string): WebContents {
    // One W4 loads has a tab's settings, offscreen under the screenshot harness too (only window.open's can't be).
    const view = new WebContentsView(guest ? { webContents: guest } : { webPreferences: webPreferences(workspace) });
    view.setBackgroundColor("#ffffff");
    view.setBorderRadius(RADIUS);
    const popup: Popup = { id: this.nextId++, view, workspace, requested: url, favicon: null, detach: [], shown: false };
    this.stack.push(popup);
    this.win.contentView.addChildView(view);
    this.wire(popup);
    if (!guest) loadPage(view.webContents, url);
    this.layout();
    this.emit();
    return view.webContents;
  }

  private wire(popup: Popup): void {
    const wc = popup.view.webContents;
    // Once it's a tab (or closed), its listeners here stay quiet.
    const mine = () => this.stack.includes(popup);
    const changed = () => mine() && this.emit();
    const onKey = (event: Electron.Event, input: Electron.Input) => {
      // ⌘W closes it, as it closes a browser's window.
      if (input.type !== "keyDown" || !(input.meta || input.control) || input.alt || input.key.toLowerCase() !== "w") return;
      event.preventDefault();
      this.close(popup.id);
    };
    wc.on("before-input-event", onKey);
    popup.detach.push(
      attachPageMenu(wc, pageMenuOptions(this.win, (url) => this.openTab(url, popup.workspace))),
      attachHistoryKeys(wc),
      () => void wc.off("before-input-event", onKey),
    );
    wc.on("page-title-updated", (_e, title) => {
      if (!mine()) return;
      recordTitle(wc.getURL(), title);
      this.emit();
    });
    wc.on("page-favicon-updated", (_e, icons) => {
      if (mine()) popup.favicon = icons[0] ?? null;
    });
    wc.on("did-navigate", (_e, url) => {
      if (!mine()) return;
      recordVisit(url, wc.getTitle());
      this.emit();
    });
    wc.on("did-navigate-in-page", changed);
    wc.on("did-start-loading", changed);
    wc.on("did-stop-loading", changed);
    wc.on("will-navigate", (event, url) => {
      if (mine() && !isWebUrl(url)) event.preventDefault();
    });
    // Its own popups go over it; its links to a new tab open a tab.
    wc.setWindowOpenHandler(this.handler(popup.workspace, (url) => this.openTab(url, popup.workspace)));
    // The page closed itself (window.close()).
    wc.once("destroyed", () => {
      if (!mine()) return;
      this.take(popup);
      if (!this.win.isDestroyed()) this.win.contentView.removeChildView(popup.view);
    });
  }

  private find(id: number): Popup | undefined {
    return this.stack.find((p) => p.id === id);
  }

  /** Off the stack (closed, or now a tab): its listeners here go. */
  private take(popup: Popup): void {
    this.stack = this.stack.filter((p) => p !== popup);
    for (const off of popup.detach.splice(0)) off();
    this.layout();
    this.emit();
  }

  close(id: number): void {
    const popup = this.find(id);
    if (!popup) return;
    this.take(popup);
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(popup.view);
    if (!popup.view.webContents.isDestroyed()) popup.view.webContents.close();
  }

  /** Makes it a tab: its page goes along as it is (still signed in, still reachable by its opener). */
  toTab(id: number): void {
    const popup = this.find(id);
    if (!popup || popup.view.webContents.isDestroyed()) return;
    this.take(popup);
    popup.view.setBorderRadius(0);
    this.makeTab(popup.view, popup.workspace, popup.favicon);
  }

  command(cmd: OldWebCommand): void {
    const wc = this.stack.at(-1)?.view.webContents;
    if (wc && !wc.isDestroyed()) runCommand(wc, cmd);
  }

  /** Where the UI draws the popup's page, or null while it's hidden (the UI is drawn over it). */
  setBounds(rect: Rect | null): void {
    this.bounds = rect && rect.width > 0 && rect.height > 0 ? rect : null;
    this.layout();
  }

  /** The newest popup's page as it looks now (a JPEG data: URL), for the UI to show while it's drawn over it. */
  async snapshot(): Promise<string | null> {
    const view = this.stack.at(-1)?.view;
    if (!view || view.webContents.isDestroyed()) return null;
    const image = await view.webContents.capturePage(undefined, { stayHidden: true }).catch(() => null);
    return image && !image.isEmpty() ? `data:image/jpeg;base64,${image.toJPEG(82).toString("base64")}` : null;
  }

  /** The popup showing `wc`: its profile and where it's drawn (null while hidden). Autofill places its dropdown so. */
  locate(wc: WebContents): { tabId: null; profile: string; bounds: Rect | null } | null {
    const popup = this.stack.find((p) => p.view.webContents === wc);
    if (!popup) return null;
    return { tabId: null, profile: popup.workspace, bounds: popup === this.stack.at(-1) ? this.bounds : null };
  }

  /** The popup's page showing now, and where (for the screenshot harness). */
  visible(): { view: WebContentsView; bounds: Rect } | null {
    const top = this.stack.at(-1);
    return top && this.bounds ? { view: top.view, bounds: this.bounds } : null;
  }

  private layout(): void {
    const top = this.stack.at(-1);
    for (const p of this.stack) placeView(p.view, p === top ? this.bounds : null);
    if (!top || !this.bounds || this.win.isDestroyed()) return;
    // Above every other page (a tab woken since would be over it).
    this.win.contentView.addChildView(top.view);
    // On screen for the first time: it has the keyboard, as a browser's new window does (a sign-in form, ready to type in).
    if (!top.shown) {
      top.shown = true;
      top.view.webContents.focus();
    }
  }

  /** Tells the UI which popup shows (null: none). */
  emit(): void {
    if (this.win.isDestroyed()) return;
    const top = this.stack.at(-1);
    const wc = top?.view.webContents;
    const popup: WebPopup | null =
      top && wc && !wc.isDestroyed()
        ? {
            id: top.id,
            url: wc.getURL() || top.requested,
            title: wc.getTitle(),
            loading: wc.isLoading(),
            canGoBack: wc.navigationHistory.canGoBack(),
            canGoForward: wc.navigationHistory.canGoForward(),
          }
        : null;
    this.win.webContents.send(POPUPS.update, popup);
  }
}
