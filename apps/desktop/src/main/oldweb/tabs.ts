// Old Web: each tab is an isolated Chromium page (WebContentsView) drawn into
// the rectangle the UI reports. Tabs use their own persistent session, so
// websites never share cookies or storage with Web4 itself.
import { WebContentsView, session, type BrowserWindow, type Session } from "electron";
import type { OldWebCommand, OldWebState, Rect } from "../../shared/ipc";
import { isWebUrl } from "../security";

interface Tab {
  id: number;
  view: WebContentsView;
  title: string;
  url: string;
  favicon: string | null;
  loading: boolean;
}

export function normalizeUrl(input: string): string {
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[^\s]+\.[^\s]{2,}$/.test(text) || /^localhost(:\d+)?(\/|$)/.test(text)) return `https://${text}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
}

let oldWebSession: Session | null = null;
function webSession(): Session {
  if (oldWebSession) return oldWebSession;
  oldWebSession = session.fromPartition("persist:oldweb");
  oldWebSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === "fullscreen"));
  return oldWebSession;
}

export class TabManager {
  private tabs = new Map<number, Tab>();
  private activeId: number | null = null;
  private nextId = 1;
  private bounds: Rect | null = null;

  constructor(private win: BrowserWindow) {}

  create(url: string): number {
    const id = this.nextId++;
    const view = new WebContentsView({
      // The screenshot harness keeps the window hidden; offscreen rendering still paints.
      webPreferences: { sandbox: true, contextIsolation: true, session: webSession(), offscreen: Boolean(process.env.W4_SCREENSHOT) },
    });
    view.setBackgroundColor("#ffffff");
    const target = normalizeUrl(url);
    const tab: Tab = { id, view, title: new URL(target).host, url: target, favicon: null, loading: true };
    this.tabs.set(id, tab);
    this.win.contentView.addChildView(view);
    this.wire(tab);
    void view.webContents.loadURL(target).catch(() => undefined);
    this.activate(id);
    return id;
  }

  private wire(tab: Tab): void {
    const wc = tab.view.webContents;
    const update = (patch: Partial<Tab>) => {
      Object.assign(tab, patch);
      this.emit();
    };
    wc.on("page-title-updated", (_e, title) => update({ title }));
    wc.on("page-favicon-updated", (_e, icons) => {
      const icon = icons[0];
      if (icon) void faviconDataUrl(icon).then((favicon) => favicon && update({ favicon }));
    });
    wc.on("did-navigate", (_e, url) => update({ url }));
    wc.on("did-navigate-in-page", (_e, url) => update({ url }));
    wc.on("did-start-loading", () => update({ loading: true }));
    wc.on("did-stop-loading", () => update({ loading: false }));
    wc.on("will-navigate", (event, url) => {
      if (!isWebUrl(url)) event.preventDefault();
    });
    wc.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) this.create(url);
      return { action: "deny" };
    });
  }

  activate(id: number): void {
    if (!this.tabs.has(id)) return;
    this.activeId = id;
    this.layout();
    this.emit();
  }

  close(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.win.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
    this.tabs.delete(id);
    if (this.activeId === id) this.activeId = [...this.tabs.keys()].pop() ?? null;
    this.layout();
    this.emit();
  }

  navigate(input: string): void {
    const tab = this.active();
    if (!tab) {
      this.create(input);
      return;
    }
    void tab.view.webContents.loadURL(normalizeUrl(input)).catch(() => undefined);
  }

  command(cmd: OldWebCommand): void {
    const wc = this.active()?.view.webContents;
    if (!wc) return;
    const nav = wc.navigationHistory;
    if (cmd === "back" && nav.canGoBack()) nav.goBack();
    if (cmd === "forward" && nav.canGoForward()) nav.goForward();
    if (cmd === "reload") wc.reload();
    if (cmd === "stop") wc.stop();
  }

  setBounds(rect: Rect | null): void {
    this.bounds = rect;
    this.layout();
  }

  active(): Tab | undefined {
    return this.activeId === null ? undefined : this.tabs.get(this.activeId);
  }

  activeBounds(): Rect | null {
    return this.active() ? this.bounds : null;
  }

  private layout(): void {
    for (const tab of this.tabs.values()) {
      const visible = tab.id === this.activeId && this.bounds !== null;
      tab.view.setVisible(visible);
      if (visible && this.bounds) tab.view.setBounds(roundRect(this.bounds));
    }
  }

  emit(): void {
    if (this.win.isDestroyed()) return;
    const tabs = [...this.tabs.values()].map(({ id, title, url, favicon, loading, view }) => ({
      id,
      title,
      url,
      favicon,
      loading,
      canGoBack: view.webContents.navigationHistory.canGoBack(),
      canGoForward: view.webContents.navigationHistory.canGoForward(),
    }));
    const state: OldWebState = { tabs, activeId: this.activeId };
    this.win.webContents.send("oldweb:update", state);
  }
}

/** Favicons are fetched here and handed to the UI as data: URLs (its CSP blocks remote images). */
async function faviconDataUrl(url: string): Promise<string | null> {
  if (!/^https?:\/\//i.test(url)) return url.startsWith("data:image/") ? url : null;
  try {
    const res = await webSession().fetch(url, { signal: AbortSignal.timeout(5000) });
    const type = res.headers.get("content-type") ?? "image/x-icon";
    if (!res.ok || !type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 64_000) return null;
    return `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function roundRect(r: Rect): Rect {
  return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
}
