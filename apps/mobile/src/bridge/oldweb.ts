// Old Web on a phone: the same tabs as desktop (sidebar entries, Arc-style pins,
// asleep until opened, 12 h archive) with real web views from the WebTabs plugin
// (WKWebView on iPhone, Android's WebView) drawn where the UI reports. State and
// history persist in Preferences; website logins persist per profile on the phone.
import { Preferences } from "@capacitor/preferences";
import type { PluginListenerHandle } from "@capacitor/core";
import type { OldWebCommand, OldWebState, OldWebTab, Rect, W4Bridge } from "../../../desktop/src/shared/ipc";
import { normalizeUrl, searchVisits, type Visit } from "./web-history";
import { AREA_BASE, webTabs } from "./webtabs";
import { closedView, openedView } from "./web-views";
import { isSearchUrl } from "../../../desktop/src/shared/search";

type Update = { id: number; url?: string; title?: string; loading?: boolean; canGoBack?: boolean; canGoForward?: boolean; favicon?: string };
interface WebTabsPlugin {
  /** `profile`: whose website logins it uses. */
  open(o: { id: number; url: string; profile: string }): Promise<void>;
  close(o: { id: number }): Promise<void>;
  show(o: { id: number; x: number; y: number; width: number; height: number }): Promise<void>;
  hide(): Promise<void>;
  load(o: { id: number; url: string }): Promise<void>;
  command(o: { id: number; command: OldWebCommand }): Promise<void>;
  addListener(event: "update", cb: (u: Update) => void): Promise<PluginListenerHandle>;
  addListener(event: "newWindow", cb: (u: { id: number; url: string }) => void): Promise<PluginListenerHandle>;
}
const WebTabs = webTabs<WebTabsPlugin>();

const TABS_KEY = "w4.oldweb.tabs";
const HISTORY_KEY = "w4.oldweb.history";

type Tab = Omit<OldWebTab, "sleeping"> & { awake: boolean };
const readJson = async <T>(key: string, fallback: T): Promise<T> => JSON.parse((await Preferences.get({ key })).value ?? "null") ?? fallback;

/** A tab just added at `url` (not yet woken); a pinned one is pinned at `url`. */
function newTab(id: number, url: string, title: string, workspace: string, o: { pinned: boolean; loading: boolean }): Tab {
  const now = Date.now();
  return { id, url, title, favicon: null, loading: o.loading, canGoBack: false, canGoForward: false, pinned: o.pinned, pinnedUrl: o.pinned ? url : null, workspace, lastActiveAt: now, openedAt: now, awake: false };
}

class Tabs {
  tabs = new Map<number, Tab>();
  visits = new Map<string, Visit>();
  nextId = 1;
  activeId: number | null = null;
  bounds: Rect | null = null;
  listeners = new Set<(s: OldWebState) => void>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  async load(): Promise<void> {
    const saved = await readJson<{ tabs: Tab[]; nextId: number } | null>(TABS_KEY, null);
    // Open ones stay until "Delete quiet websites" closes them (Settings → Conversations).
    for (const t of saved?.tabs ?? []) this.tabs.set(t.id, { ...t, openedAt: t.openedAt ?? t.lastActiveAt, awake: false, loading: false, canGoBack: false, canGoForward: false });
    this.nextId = saved?.nextId ?? 1;
    for (const v of await readJson<Visit[]>(HISTORY_KEY, [])) this.visits.set(v.url, v);
    await WebTabs.addListener("update", (u) => this.onUpdate(u));
    // Room layouts' website areas (ids from AREA_BASE) handle their own new windows.
    await WebTabs.addListener("newWindow", ({ id, url }) => id < AREA_BASE && this.create(url, this.tabs.get(id)?.workspace ?? "personal"));
  }

  changed(): void {
    this.saveTimer ??= setTimeout(() => {
      this.saveTimer = null;
      const list = [...this.tabs.values()].map(({ awake: _a, loading: _l, canGoBack: _b, canGoForward: _f, ...t }) => t);
      void Preferences.set({ key: TABS_KEY, value: JSON.stringify({ tabs: list, nextId: this.nextId }) });
      void Preferences.set({ key: HISTORY_KEY, value: JSON.stringify([...this.visits.values()].sort((a, b) => b.lastVisit - a.lastVisit).slice(0, 1000)) });
    }, 400);
    this.emit();
  }

  emit(): void {
    const state: OldWebState = { tabs: [...this.tabs.values()].map(({ awake, ...t }) => ({ ...t, sleeping: !awake })), activeId: this.activeId };
    for (const cb of this.listeners) cb(state);
  }

  /** What the native side was last told ("hidden", or the tab and its rectangle): the same again isn't sent. */
  private shown: string | null = null;

  layout(): void {
    const tab = this.activeId === null ? undefined : this.tabs.get(this.activeId);
    const b = this.bounds;
    const next = tab?.awake && b ? `${tab.id}:${b.x}:${b.y}:${b.width}:${b.height}` : "hidden";
    // Keyboard animations and every tab update ask again; the page only moves when this changes.
    if (next === this.shown) return;
    this.shown = next;
    if (tab?.awake && b) void WebTabs.show({ id: tab.id, ...b });
    else void WebTabs.hide();
  }

  wake(tab: Tab): void {
    if (tab.awake) return;
    tab.awake = true;
    tab.loading = true;
    // A new native view (on top, hidden): the next layout has to place it.
    this.shown = null;
    openedView(tab.id, tab.workspace);
    void WebTabs.open({ id: tab.id, url: tab.url, profile: tab.workspace });
  }

  create(url: string, workspace: string): void {
    const target = normalizeUrl(url);
    const id = this.nextId++;
    this.tabs.set(id, newTab(id, target, new URL(target).host, workspace, { pinned: false, loading: true }));
    this.activate(id);
  }

  activate(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.wake(tab);
    tab.lastActiveAt = Date.now();
    this.activeId = id;
    this.layout();
    this.changed();
  }

  close(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    if (tab.awake) void WebTabs.close({ id });
    closedView(id);
    tab.awake = false;
    this.shown = null;
    if (!tab.pinned) this.tabs.delete(id);
    if (this.activeId === id) this.activeId = null;
    this.layout();
    this.changed();
  }

  private onUpdate(u: Update): void {
    const tab = this.tabs.get(u.id);
    if (!tab) return;
    if (u.url && u.url !== tab.url && /^https?:/.test(u.url)) this.recordVisit(u.url, u.title ?? tab.title);
    for (const [k, v] of Object.entries(u)) if (k !== "id" && v !== undefined && v !== "") (tab as Record<string, unknown>)[k] = v;
    const visit = u.title ? this.visits.get(tab.url.replace(/#.*$/, "")) : undefined;
    if (visit && u.title) visit.title = u.title;
    this.changed();
  }

  private recordVisit(url: string, title: string): void {
    if (isSearchUrl(url)) return;
    const k = url.replace(/#.*$/, "");
    const prev = this.visits.get(k);
    this.visits.set(k, { url: k, title: title || prev?.title || k, visits: (prev?.visits ?? 0) + 1, lastVisit: Date.now() });
  }
}

export async function createOldWeb(): Promise<W4Bridge["oldWeb"]> {
  const s = new Tabs();
  await s.load();
  return {
    open: (url, workspace) => s.create(url, workspace),
    activate: (id) => s.activate(id),
    close: (id) => s.close(id),
    addPinned(url, title, workspace) {
      const target = normalizeUrl(url);
      if ([...s.tabs.values()].some((t) => t.pinned && t.workspace === workspace && (t.pinnedUrl ?? t.url) === target)) return;
      const id = s.nextId++;
      s.tabs.set(id, newTab(id, target, title || new URL(target).host, workspace, { pinned: true, loading: false }));
      s.changed();
    },
    setPinned(id, pinned) {
      const tab = s.tabs.get(id);
      if (!tab) return;
      tab.pinned = pinned;
      tab.pinnedUrl = pinned ? tab.url : null;
      s.changed();
    },
    // Like the desktop: it reopens with that profile's logins, not these.
    moveTo(id, workspace) {
      const tab = s.tabs.get(id);
      if (!tab || tab.workspace === workspace) return;
      const awake = tab.awake;
      if (awake) void WebTabs.close({ id });
      closedView(id);
      tab.awake = false;
      tab.workspace = workspace;
      if (awake && s.activeId === id) s.activate(id);
      else s.layout();
      s.changed();
    },
    resetToPinned(id) {
      const tab = s.tabs.get(id);
      if (!tab?.pinnedUrl) return;
      tab.url = tab.pinnedUrl;
      if (tab.awake) void WebTabs.load({ id, url: tab.pinnedUrl });
      s.activate(id);
    },
    navigate(input, workspace) {
      const tab = s.activeId === null ? undefined : s.tabs.get(s.activeId);
      if (!tab?.awake) return s.create(input, workspace);
      void WebTabs.load({ id: tab.id, url: normalizeUrl(input) });
    },
    command: (cmd) => s.activeId !== null && void WebTabs.command({ id: s.activeId, command: cmd }),
    // The address bar is the UI's own on a phone; pages have their native menus.
    setAddressBarShown: () => undefined,
    onAddressBarToggle: () => () => undefined,
    reload: (id) => {
      const tab = s.tabs.get(id);
      if (tab?.awake) void WebTabs.command({ id, command: "reload" });
      else if (tab) s.activate(id);
    },
    setBounds(rect) {
      s.bounds = rect;
      s.layout();
    },
    onUpdate(cb) {
      s.listeners.add(cb);
      queueMicrotask(() => s.emit());
      return () => s.listeners.delete(cb);
    },
    searchHistory: async (query) => searchVisits(s.visits, query),
    onShortcut: () => () => undefined,
  };
}
