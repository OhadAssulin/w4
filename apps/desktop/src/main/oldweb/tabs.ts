// Old Web: each website is a tab drawn into the rectangle the UI reports
// (WebContentsView). Tabs show in the sidebar like conversations; pinned ones
// persist across restarts (saved-tabs.ts) and sleep until opened, like Arc.
// They use their own persistent session, so websites never share cookies or
// storage with W4 itself, and logins survive restarts.
import { WebContentsView, session, type BrowserWindow, type MenuItemConstructorOptions, type Session, type WebContents } from "electron";
import { join } from "node:path";
import { attachHistoryKeys, attachPageMenu, pageMenu, pageMenuOptions, type PageMenuOptions } from "./context-menu";
import { searchUrl } from "../../shared/search";
import type { OldWebCommand, OldWebState, PageShot, Rect } from "../../shared/ipc";
import { isWebUrl } from "../security";
import { recordTitle, recordVisit } from "./history";
import { loadTabs, saveTabs, type SavedTab } from "./saved-tabs";
import { chromeUserAgent } from "./user-agent";

/** Browser shortcuts that should reach W4 even while a website has focus. */
const FORWARDED_KEYS = new Set(["t", "k", "l", "w", "d", "r", "[", "]", "n", ",", "\\"]);

interface Tab extends SavedTab {
  openedAt: number;
  /** null while asleep (restored from disk, or a pinned site that was closed). */
  view: WebContentsView | null;
  loading: boolean;
}

/** A page's snapshot, as a JPEG data: URL, with where it's drawn. */
export async function shotOf(view: WebContentsView, rect: Rect): Promise<PageShot | null> {
  // Hidden (covered) pages too: they stay hidden while painted for the snapshot.
  const image = await view.webContents.capturePage(undefined, { stayHidden: true }).catch(() => null);
  if (!image || image.isEmpty()) return null;
  return { rect, url: `data:image/jpeg;base64,${image.toJPEG(82).toString("base64")}` };
}

export function normalizeUrl(input: string): string {
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[^\s]+\.[^\s]{2,}$/.test(text) || /^localhost(:\d+)?(\/|$)/.test(text)) return `https://${text}`;
  return searchUrl(text);
}

/**
 * One browser session per profile (like Arc/Dia): each profile keeps its own
 * logins and storage. Personal uses the original partition, so logins from
 * before profiles stay where they were.
 */
const sessions = new Map<string, Session>();
export const partitionFor = (profile = "personal") => (profile === "personal" ? "persist:oldweb" : `persist:oldweb-${profile.replace(/[^a-z0-9-]/g, "")}`);
export function webSession(profile?: string): Session {
  const partition = partitionFor(profile);
  const known = sessions.get(partition);
  if (known) return known;
  const s = session.fromPartition(partition);
  // Websites see Chrome, not Electron (some, like Google's sign-in, turn Electron away).
  s.setUserAgent(chromeUserAgent());
  // W4 Passwords' autofill, in every frame's isolated world (see preload/autofill.ts).
  s.registerPreloadScript({ type: "frame", id: "w4-autofill", filePath: join(import.meta.dirname, "../preload/autofill.cjs") });
  s.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === "fullscreen"));
  sessions.set(partition, s);
  return s;
}

/** Is this one of the websites' sessions (not W4's own)? */
export const isWebSession = (s: Session) => [...sessions.values()].includes(s);

/** What website views need: sandboxed, isolated, the preload in iframes too (autofill), offscreen for the screenshot harness. */
export const webPreferences = (profile?: string): Electron.WebPreferences => ({
  sandbox: true,
  contextIsolation: true,
  nodeIntegrationInSubFrames: true,
  session: webSession(profile),
  offscreen: Boolean(process.env.W4_SCREENSHOT),
});

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

export class TabManager {
  private tabs = new Map<number, Tab>();
  private activeId: number | null = null;
  private nextId: number;
  private bounds: Rect | null = null;
  private covered = false;

  constructor(private win: BrowserWindow) {
    const saved = loadTabs();
    this.nextId = saved.nextId;
    for (const t of saved.tabs) this.tabs.set(t.id, { ...t, openedAt: t.openedAt ?? t.lastActiveAt, view: null, loading: false });
  }

  /** Opens a website in a new tab in `workspace` and shows it. */
  create(url: string, workspace = "personal"): number {
    const target = normalizeUrl(url);
    const id = this.nextId++;
    const tab: Tab = { id, url: target, title: hostOf(target), favicon: null, pinned: false, pinnedUrl: null, workspace, lastActiveAt: Date.now(), openedAt: Date.now(), view: null, loading: true };
    this.tabs.set(id, tab);
    this.wake(tab);
    this.activate(id);
    return id;
  }

  /** A site pinned on another of your devices: added here pinned and asleep (it loads when you open it). */
  addPinned(url: string, title: string, workspace = "personal"): boolean {
    const target = normalizeUrl(url);
    if ([...this.tabs.values()].some((t) => t.pinned && t.workspace === workspace && (t.pinnedUrl ?? t.url) === target)) return false;
    const id = this.nextId++;
    this.tabs.set(id, { id, url: target, title: title || hostOf(target), favicon: null, pinned: true, pinnedUrl: target, workspace, lastActiveAt: Date.now(), openedAt: Date.now(), view: null, loading: false });
    this.changed();
    return true;
  }

  /** How many sites are pinned (all profiles): pinned sites sync, 100 at most (w4.sites). */
  pinnedCount(): number {
    return [...this.tabs.values()].filter((t) => t.pinned).length;
  }

  private wake(tab: Tab): void {
    if (tab.view) return;
    // The screenshot harness keeps the window hidden; offscreen rendering still paints.
    const view = new WebContentsView({ webPreferences: webPreferences(tab.workspace) });
    view.setBackgroundColor("#ffffff");
    tab.view = view;
    tab.loading = true;
    this.win.contentView.addChildView(view);
    this.wire(tab, view);
    void view.webContents.loadURL(tab.url).catch(() => undefined);
  }

  private sleep(tab: Tab): void {
    if (!tab.view) return;
    this.win.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
    tab.view = null;
    tab.loading = false;
  }

  private wire(tab: Tab, view: WebContentsView): void {
    const wc = view.webContents;
    attachPageMenu(wc, this.menuOptions(tab));
    attachHistoryKeys(wc);
    const update = (patch: Partial<Tab>) => {
      if (tab.view !== view) return;
      Object.assign(tab, patch);
      this.changed();
    };
    wc.on("page-title-updated", (_e, title) => {
      recordTitle(tab.url, title);
      update({ title });
    });
    wc.on("page-favicon-updated", (_e, icons) => {
      const icon = icons[0];
      if (icon) void faviconDataUrl(icon).then((favicon) => favicon && update({ favicon }));
    });
    wc.on("did-navigate", (_e, url) => {
      recordVisit(url, wc.getTitle());
      update({ url });
    });
    wc.on("did-navigate-in-page", (_e, url) => update({ url }));
    wc.on("did-start-loading", () => update({ loading: true }));
    wc.on("did-stop-loading", () => update({ loading: false }));
    wc.on("will-navigate", (event, url) => {
      if (!isWebUrl(url)) event.preventDefault();
    });
    // The page has keyboard focus here, so ⌘T / ⌘K / ⌘L… would never reach the UI.
    wc.on("before-input-event", (event, input) => {
      // Esc leaves full screen even while the page has focus.
      if (input.type === "keyDown" && input.key === "Escape" && !input.meta && !input.control && this.win.isFullScreen()) {
        event.preventDefault();
        this.win.setFullScreen(false);
        return;
      }
      if (input.type !== "keyDown" || !(input.meta || input.control) || input.alt) return;
      const k = input.key.toLowerCase();
      if (!FORWARDED_KEYS.has(k)) return;
      event.preventDefault();
      if (!this.win.isDestroyed()) this.win.webContents.send("oldweb:shortcut", { key: k, shift: input.shift });
    });
    wc.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) this.create(url, tab.workspace);
      return { action: "deny" };
    });
  }

  /** Shows a tab, waking it (at its last page) if it was asleep. */
  activate(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.wake(tab);
    tab.lastActiveAt = Date.now();
    this.activeId = id;
    this.layout();
    this.changed();
  }

  private menuOptions(tab: Tab): PageMenuOptions {
    return pageMenuOptions(this.win, (url) => this.create(url, tab.workspace));
  }

  /** The active page's right-click menu for `params`, as it would show (for the screenshot harness). */
  activeMenu(params: Electron.ContextMenuParams): MenuItemConstructorOptions[] | null {
    const tab = this.active();
    return tab?.view ? pageMenu(tab.view.webContents, params, this.menuOptions(tab)) : null;
  }

  /** Reloads a tab, shown or not (a sleeping one wakes, at its page, still hidden). */
  reload(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    if (tab.view) {
      tab.view.webContents.reload();
      return;
    }
    this.wake(tab);
    this.layout();
    this.changed();
  }

  /** Pinned sites go back to sleep but stay in the sidebar; other tabs are closed. */
  close(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.sleep(tab);
    if (!tab.pinned) this.tabs.delete(id);
    if (this.activeId === id) this.activeId = null;
    this.layout();
    this.changed();
  }

  setPinned(id: number, pinned: boolean): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    tab.pinned = pinned;
    tab.pinnedUrl = pinned ? tab.url : null;
    this.changed();
  }

  /** Moves a site to another profile. It reopens in that profile's session (its logins, not these). */
  moveTo(id: number, workspace: string): void {
    const tab = this.tabs.get(id);
    if (!tab || tab.workspace === workspace) return;
    const awake = Boolean(tab.view);
    this.sleep(tab);
    tab.workspace = workspace;
    if (awake && this.activeId === id) this.wake(tab);
    this.layout();
    this.changed();
  }

  /** Arc's "back to pinned page": return a pinned site to where it was pinned. */
  resetToPinned(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab?.pinnedUrl) return;
    tab.url = tab.pinnedUrl;
    if (tab.view) void tab.view.webContents.loadURL(tab.pinnedUrl).catch(() => undefined);
    this.activate(id);
  }

  navigate(input: string, workspace?: string): void {
    const tab = this.active();
    if (!tab?.view) {
      this.create(input, workspace);
      return;
    }
    void tab.view.webContents.loadURL(normalizeUrl(input)).catch(() => undefined);
  }

  command(cmd: OldWebCommand): void {
    const wc = this.active()?.view?.webContents;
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

  /**
   * The UI draws over the page (the undocked sidebar, a menu, a dialog): the page
   * steps aside and the UI shows its snapshot in its place, so the UI is on top
   * and gets the mouse (a native view would cover it and swallow the cursor).
   */
  setCovered(on: boolean): void {
    this.covered = on;
    this.layout();
  }

  /** The page as it looks now, and where it's drawn (for that snapshot): also while covered (what's under the UI changed). */
  async snapshot(): Promise<PageShot | null> {
    const view = this.active()?.view;
    const rect = this.bounds;
    if (!view || !rect) return null;
    return shotOf(view, rect);
  }

  active(): Tab | undefined {
    return this.activeId === null ? undefined : this.tabs.get(this.activeId);
  }

  /** Where the active page is drawn (null while it's hidden, or covered by the UI). */
  activeBounds(): Rect | null {
    return this.active()?.view && !this.covered ? this.bounds : null;
  }

  /** The tab showing `wc`: its id, profile, and where it's drawn (null while hidden or covered). */
  locate(wc: WebContents): { tabId: number; profile: string; bounds: Rect | null } | null {
    for (const t of this.tabs.values()) {
      if (t.view?.webContents !== wc) continue;
      return { tabId: t.id, profile: t.workspace, bounds: t.id === this.activeId && !this.covered ? this.bounds : null };
    }
    return null;
  }

  /** The active tab's page (for the screenshot harness). */
  activeView(): WebContentsView | null {
    return this.active()?.view ?? null;
  }

  private layout(): void {
    for (const tab of this.tabs.values()) {
      if (!tab.view) continue;
      const visible = tab.id === this.activeId && this.bounds !== null && !this.covered;
      tab.view.setVisible(visible);
      if (visible && this.bounds) tab.view.setBounds(roundRect(this.bounds));
    }
  }

  private changed(): void {
    saveTabs({ tabs: [...this.tabs.values()].map(({ view: _v, loading: _l, ...saved }) => saved), nextId: this.nextId });
    this.emit();
  }

  emit(): void {
    if (this.win.isDestroyed()) return;
    const tabs = [...this.tabs.values()].map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      favicon: t.favicon,
      loading: t.loading,
      canGoBack: t.view?.webContents.navigationHistory.canGoBack() ?? false,
      canGoForward: t.view?.webContents.navigationHistory.canGoForward() ?? false,
      pinned: t.pinned,
      pinnedUrl: t.pinnedUrl,
      sleeping: !t.view,
      workspace: t.workspace,
      lastActiveAt: t.lastActiveAt,
      openedAt: t.openedAt,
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

export function roundRect(r: Rect): Rect {
  return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
}
