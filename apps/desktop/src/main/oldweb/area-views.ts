// Website areas of room layouts: a page per area, drawn where the area is (several
// at once, unlike Old Web's one active tab). In a profile's session, like tabs, so
// each person browses with their own logins. "Follow along": for people who can't
// change the layout an area is locked: link clicks, form posts and new windows
// don't navigate it (the UI offers to open them in a tab of their own); only the
// page editors move it to loads (programmatically, which a lock doesn't stop).
import { WebContentsView, type BrowserWindow } from "electron";
import type { AreaViewUpdate, OldWebCommand, Rect } from "../../shared/ipc";
import { isWebUrl } from "../security";
import { webSession } from "./tabs";

interface AreaView {
  view: WebContentsView;
  locked: boolean;
  bounds: Rect | null;
}

export class AreaViews {
  private views = new Map<string, AreaView>();

  constructor(private win: BrowserWindow) {}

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
    const area: AreaView = { view, locked, bounds: null };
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
    area.view.setVisible(area.bounds !== null);
    if (area.bounds) area.view.setBounds({ x: Math.round(area.bounds.x), y: Math.round(area.bounds.y), width: Math.round(area.bounds.width), height: Math.round(area.bounds.height) });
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
    return [...this.views.entries()].filter(([, a]) => a.bounds).map(([key, a]) => ({ key, view: a.view, bounds: a.bounds! }));
  }

  private wire(key: string, area: AreaView): void {
    const wc = area.view.webContents;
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
