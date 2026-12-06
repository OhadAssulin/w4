// Website areas of room layouts: a page per area, drawn where the area is (several
// at once, unlike Old Web's one active tab). In a profile's session, like tabs, so
// each person browses with their own logins. "Follow along": for people who can't
// change the layout an area is locked: link clicks, form posts and new windows
// don't navigate it (the UI offers to open them in a tab of their own); only the
// page editors move it to loads (programmatically, which a lock doesn't stop).
import { app, WebContentsView, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import { attachHistoryKeys, attachPageMenu, pageMenu, type PageMenuOptions } from "./context-menu";
import { IPC } from "../../shared/ipc";
import type { AreaViewUpdate, OldWebCommand, PageShot, Rect } from "../../shared/ipc";
import { isWebUrl } from "../security";
import { shotOf, webSession } from "./tabs";

interface AreaView {
  view: WebContentsView;
  locked: boolean;
  bounds: Rect | null;
  workspace: string;
}

export class AreaViews {
  private views = new Map<string, AreaView>();
  /** The UI draws over the pages (see Tabs.setCovered): they step aside. */
  private covered = false;
  /** Areas show their address bar (yours, on this device; the same setting as websites'). */
  private addressBar = true;

  /** `openTab`: a link opened from an area's right-click menu goes to a tab of its own. */
  constructor(
    private win: BrowserWindow,
    private openTab: (url: string, workspace: string) => void = () => undefined,
  ) {}

  /** Opens (or re-targets) an area's page. */
  open(key: string, url: string, workspace: string, locked: boolean): void {
    const known = this.views.get(key);
    if (known) {
      known.locked = locked;
      if (known.view.webContents.getURL() !== url) void known.view.webContents.loadURL(url).catch(() => undefined);
      return;
    }
    const view = new WebContentsView({
      webPreferences: { sandbox: true, contextIsolation: true, session: webSession(workspace), offscreen: Boolean(process.env.W4_SCREENSHOT) },
    });
    view.setBackgroundColor("#ffffff");
    view.setVisible(false);
    const area: AreaView = { view, locked, bounds: null, workspace };
    this.views.set(key, area);
    this.win.contentView.addChildView(view);
    this.wire(key, area);
    void view.webContents.loadURL(url).catch(() => undefined);
  }

  load(key: string, url: string): void {
    const area = this.views.get(key);
    if (area && area.view.webContents.getURL() !== url) void area.view.webContents.loadURL(url).catch(() => undefined);
  }

  setLocked(key: string, locked: boolean): void {
    const area = this.views.get(key);
    if (area) area.locked = locked;
  }

  setBounds(key: string, rect: Rect | null): void {
    const area = this.views.get(key);
    if (!area) return;
    area.bounds = rect && rect.width > 0 && rect.height > 0 ? rect : null;
    this.place(area);
  }

  setAddressBarShown(shown: boolean): void {
    this.addressBar = shown;
  }

  private menuOptions(area: AreaView): PageMenuOptions {
    return {
      win: this.win,
      openTab: (url) => this.openTab(url, area.workspace),
      locked: () => area.locked,
      addressBar: { shown: () => this.addressBar, toggle: () => !this.win.isDestroyed() && this.win.webContents.send(IPC.oldWebAddressBarToggle) },
      dev: !app.isPackaged,
    };
  }

  /** The n-th area page showing's right-click menu for `params`, as it would show (for the screenshot harness). */
  menuFor(n: number, params: Electron.ContextMenuParams): MenuItemConstructorOptions[] | null {
    const shown = this.visible().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)[n - 1];
    const area = shown ? this.views.get(shown.key) : undefined;
    return area ? pageMenu(area.view.webContents, params, this.menuOptions(area)) : null;
  }

  setCovered(on: boolean): void {
    this.covered = on;
    for (const area of this.views.values()) this.place(area);
  }

  /** The pages showing now, as they look, and where (for the UI's snapshots while covered). */
  async snapshots(): Promise<PageShot[]> {
    const shown = [...this.views.values()].filter((a) => a.bounds);
    const shots = await Promise.all(shown.map((a) => shotOf(a.view, a.bounds as Rect)));
    return shots.filter((s): s is PageShot => s !== null);
  }

  private place(area: AreaView): void {
    const show = area.bounds !== null && !this.covered;
    area.view.setVisible(show);
    if (show && area.bounds) area.view.setBounds({ x: Math.round(area.bounds.x), y: Math.round(area.bounds.y), width: Math.round(area.bounds.width), height: Math.round(area.bounds.height) });
  }

  command(key: string, cmd: OldWebCommand): void {
    const area = this.views.get(key);
    if (!area) return;
    const wc = area.view.webContents;
    // Back and forward are navigation too: not for a locked (followed) area.
    if (area.locked && (cmd === "back" || cmd === "forward")) return;
    if (cmd === "back" && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    if (cmd === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    if (cmd === "reload") wc.reload();
    if (cmd === "stop") wc.stop();
  }

  close(key: string): void {
    const area = this.views.get(key);
    if (!area) return;
    this.views.delete(key);
    this.win.contentView.removeChildView(area.view);
    area.view.webContents.close();
  }

  /** The pages showing now, where (for the screenshot harness). */
  visible(): { view: WebContentsView; bounds: Rect; key: string }[] {
    if (this.covered) return [];
    return [...this.views.entries()].filter(([, a]) => a.bounds).map(([key, a]) => ({ key, view: a.view, bounds: a.bounds! }));
  }

  private wire(key: string, area: AreaView): void {
    const wc = area.view.webContents;
    attachPageMenu(wc, this.menuOptions(area));
    attachHistoryKeys(wc, () => area.locked);
    const send = (patch: Partial<AreaViewUpdate> = {}) => {
      if (this.win.isDestroyed() || !this.views.has(key)) return;
      const update: AreaViewUpdate = {
        key,
        url: wc.getURL(),
        title: wc.getTitle(),
        loading: wc.isLoading(),
        canGoBack: wc.navigationHistory.canGoBack(),
        canGoForward: wc.navigationHistory.canGoForward(),
        ...patch,
      };
      this.win.webContents.send("areaview:update", update);
    };
    const blocked = (url: string) => !this.win.isDestroyed() && this.win.webContents.send("areaview:blocked", { key, url });
    wc.on("will-navigate", (event, url) => {
      if (!isWebUrl(url)) return event.preventDefault();
      if (area.locked) {
        event.preventDefault();
        blocked(url);
      }
    });
    wc.on("did-navigate", () => send());
    wc.on("did-navigate-in-page", () => send());
    wc.on("page-title-updated", () => send());
    wc.on("did-start-loading", () => send({ loading: true }));
    wc.on("did-stop-loading", () => send({ loading: false }));
    // New windows: an editor's area goes there; anyone else is offered a tab of their own.
    wc.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) {
        if (area.locked) blocked(url);
        else void wc.loadURL(url).catch(() => undefined);
      }
      return { action: "deny" };
    });
  }
}
