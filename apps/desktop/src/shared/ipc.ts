// Typed contract between the main process, the preload bridge and the UI.
// Every payload crossing into main is validated there (see main/ipc.ts).
import type { AiBridge } from "./ai";
import type { BrowserImportBridge, PasswordsBridge } from "./passwords";
import type { PopupsBridge } from "./popups";
import type { Bindings, ShortcutId } from "./shortcuts";

export interface DesktopConfig {
  /** Server picked on the welcome screen; null = this computer (localhost). */
  serverUrl: string | null;
  apiUrl: string;
  homeserverUrl: string;
  /** LiveKit signalling URL for calls. */
  callsUrl: string;
  /** process.platform on desktop ("darwin", "win32", "linux"); "ios" on iPhone, "android" on Android. */
  platform: string;
  appVersion: string;
  /** Screenshot harness mode: the main process drives the UI through window.__w4harness. */
  harness: boolean;
  dev: boolean;
}

/** What we persist (encrypted with the OS keychain via safeStorage). */
export interface StoredSession {
  userId: string;
  deviceId: string;
  accessToken: string;
  homeserverUrl: string;
  /** Base64 key that encrypts the IndexedDB crypto store at rest. */
  storageKey: string;
}

export type DeepLink =
  | { kind: "auth"; code: string }
  | { kind: "invite"; token: string }
  | { kind: "room"; roomId: string };

/** A native page as it looks now (a JPEG data: URL), where it's drawn (CSS px). */
export interface PageShot {
  rect: Rect;
  url: string;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OldWebTab {
  id: number;
  title: string;
  url: string;
  favicon: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Pinned sites stay in the sidebar across restarts (like Arc). */
  pinned: boolean;
  /** Where a pinned site was pinned ("back to pinned page"). */
  pinnedUrl: string | null;
  /** Not loaded right now (restored from disk, or closed while pinned). */
  sleeping: boolean;
  workspace: string;
  lastActiveAt: number;
  /** When it was opened (or pinned): the sidebar's order for websites, so showing one never moves it. */
  openedAt: number;
}

export interface OldWebState {
  tabs: OldWebTab[];
  activeId: number | null;
}

export interface HistoryHit {
  url: string;
  host: string;
  title: string;
  visits: number;
  lastVisit: number;
}

export type OldWebCommand = "back" | "forward" | "reload" | "stop";

/** What the main process asks the UI to do: one of your shortcuts (pressed in a website, or from the View menu), or leave W4's full screen (Esc in a website). */
export type UiCommand = ShortcutId | "exit-full-screen";

/** A room layout's website area, as its page reports. */
export interface AreaViewUpdate {
  key: string;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

export interface AppDocument {
  html: string;
  connectDomains: string[];
  resourceDomains: string[];
}

export interface ApiRequest {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Path on the W4 API, e.g. "/me". */
  path: string;
  body?: unknown;
  token?: string | null;
}

export interface ApiResponse {
  status: number;
  /** Raw response text (JSON) or "" — status 0 means the API was unreachable. */
  text: string;
}

export interface NotifyPayload {
  title: string;
  /** Second line on macOS, e.g. the group a message is from. */
  subtitle?: string;
  body: string;
  roomId: string;
  /** No sound. */
  silent?: boolean;
  /** Offer an inline reply (macOS). */
  replyable?: boolean;
}

/**
 * Settings → Notifications, as the main process needs them when the UI isn't running
 * (push from the server, macOS). `kinds`: each conversation's kind, for the dm / group / agent switches.
 */
export interface PushPrefsSnapshot {
  enabled: boolean;
  preview: "full" | "sender" | "none";
  sound: boolean;
  direct: boolean;
  groups: "all" | "mentions" | "off";
  agents: boolean;
  pausedUntil: number | null;
  muted: string[];
  kinds: Record<string, "dm" | "group" | "activity" | "agent">;
  /** Quitting W4 leaves it in the menu bar to show the server's notifications. */
  keepNotifying: boolean;
}

export interface NotificationReply {
  roomId: string;
  text: string;
}

export const IPC = {
  sessionLoad: "session:load",
  sessionSave: "session:save",
  sessionClear: "session:clear",
  deepLink: "deeplink",
  deepLinkReady: "deeplink:ready",
  beforeQuit: "app:before-quit",
  quitReady: "app:quit-ready",
  openExternal: "shell:open-external",
  notify: "notify",
  notificationClick: "notify:click",
  notificationReply: "notify:reply",
  notificationsClear: "notify:clear",
  badge: "badge",
  pushPrefs: "push:prefs",
  focus: "window:focus",
  windowFullScreen: "window:fullscreen",
  windowTrafficLights: "window:traffic-lights",
  windowFullScreenChanged: "window:fullscreen-changed",
  shortcutsSet: "shortcuts:set",
  uiCommand: "ui:command",
  appRegister: "apps:register",
  appRelease: "apps:release",
  oldWebOpen: "oldweb:open",
  oldWebActivate: "oldweb:activate",
  oldWebClose: "oldweb:close",
  oldWebPin: "oldweb:pin",
  oldWebAddPinned: "oldweb:add-pinned",
  oldWebMove: "oldweb:move",
  oldWebResetPin: "oldweb:reset-pin",
  oldWebHistory: "oldweb:history",
  oldWebShortcut: "oldweb:shortcut",
  oldWebNavigate: "oldweb:navigate",
  oldWebCommand: "oldweb:command",
  oldWebBounds: "oldweb:bounds",
  oldWebReload: "oldweb:reload",
  oldWebAddressBar: "oldweb:address-bar",
  oldWebAddressBarToggle: "oldweb:address-bar-toggle",
  pagesSnapshot: "pages:snapshot",
  pagesCover: "pages:cover",
  pagesWatchTop: "pages:watch-top",
  pagesTopEdge: "pages:top-edge",
  oldWebUpdate: "oldweb:update",
  apiRequest: "api:request",
  apiEventsOpen: "api:events-open",
  apiEventsClose: "api:events-close",
  apiEvent: "api:event",
  serverSet: "server:set",
  areaViewOpen: "areaview:open",
  areaViewLoad: "areaview:load",
  areaViewLock: "areaview:lock",
  areaViewBounds: "areaview:bounds",
  areaViewCommand: "areaview:command",
  areaViewClose: "areaview:close",
  areaViewUpdate: "areaview:update",
  areaViewBlocked: "areaview:blocked",
} as const;

export type ServerSetResult = { ok: true; restart: "auto" | "manual" } | { ok: false; error: string };

export interface W4Bridge {
  config: DesktopConfig;
  session: {
    load(): Promise<StoredSession | null>;
    save(session: StoredSession): Promise<void>;
    clear(): Promise<void>;
  };
  /** W4 API calls go through the main process (no CORS, token never in a URL bar). */
  api: {
    request(req: ApiRequest): Promise<ApiResponse>;
    /** Opens the social Server-Sent Events stream; events arrive via onEvent. */
    openEvents(token: string): void;
    closeEvents(): void;
    onEvent(cb: (json: string) => void): () => void;
  };
  /** Switch W4 server (null = this computer). Signs out and restarts the app. */
  setServer(url: string | null): Promise<ServerSetResult>;
  onDeepLink(cb: (link: DeepLink) => void): () => void;
  /** Runs `cb` (e.g. finish sending messages) before the app quits. */
  onBeforeQuit(cb: () => Promise<unknown>): () => void;
  openExternal(url: string): Promise<void>;
  /**
   * Phones: hands a file to the system's share sheet (Save to Files, Downloads, another
   * app); false if you closed it. Missing on desktop, where the download flow saves it.
   */
  saveFile?(file: { name: string; data: Blob }): Promise<boolean>;
  notify(payload: NotifyPayload): void;
  onNotificationClick(cb: (roomId: string) => void): () => void;
  /** Text typed into a notification's reply field. */
  onNotificationReply(cb: (reply: NotificationReply) => void): () => void;
  /** Takes a conversation's notifications off the screen (e.g. once it's opened). */
  clearNotifications(roomId: string): void;
  setBadge(count: number): void;
  /** Push from the server (macOS desktop): your notification choices, for when the UI isn't running. Missing on phones. */
  push?: {
    setPrefs(prefs: PushPrefsSnapshot): void;
  };
  onFocusChange(cb: (focused: boolean) => void): () => void;
  /**
   * The system's Back (Android's back gesture): `cb` takes one step back in W4 and
   * returns false where there's nowhere to go, so the system takes over. Phones only.
   */
  onSystemBack?(cb: () => boolean): () => void;
  /** The window's (macOS) full screen. */
  window: {
    /**
     * W4's full screen, on or off. The window goes full screen for it unless it
     * already was, and leaves full screen afterwards only if it went for it.
     */
    setFullScreen(on: boolean): void;
    /** macOS's window buttons: hidden while the sidebar is undocked and tucked away (they live in the sidebar). */
    setTrafficLights(visible: boolean): void;
    onFullScreenChange(cb: (on: boolean) => void): () => void;
  };
  apps: {
    /** Serves the document from an isolated w4app:// origin with its own CSP. Returns the URL. */
    register(doc: AppDocument): Promise<string>;
    release(url: string): void;
  };
  oldWeb: {
    /** Opens a website in a new tab, in the given sidebar workspace. */
    open(url: string, workspace: string): void;
    activate(id: number): void;
    /** Pinned sites go to sleep (and stay); other tabs close. */
    close(id: number): void;
    setPinned(id: number, pinned: boolean): void;
    /** A site pinned on another of your devices: added pinned and asleep, without opening it. */
    addPinned(url: string, title: string, workspace: string): void;
    /** Moves a site to another profile (it reopens with that profile's logins). */
    moveTo(id: number, workspace: string): void;
    /** Return a pinned site to the page it was pinned on. */
    resetToPinned(id: number): void;
    /** Navigates the active tab (or opens one in `workspace` if there is none). */
    navigate(input: string, workspace: string): void;
    command(cmd: OldWebCommand): void;
    /** Reloads a tab (shown or not); a sleeping one loads, still hidden. */
    reload(id: number): void;
    /** Whether websites show their address bar here (so a page's right-click menu offers to hide or show it). */
    setAddressBarShown(shown: boolean): void;
    /** "Hide / Show Address Bar" from a page's right-click menu. */
    onAddressBarToggle(cb: () => void): () => void;
    /** Where the web page should be drawn (CSS px), or null to hide it. */
    setBounds(rect: Rect | null): void;
    onUpdate(cb: (state: OldWebState) => void): () => void;
    /** Sites you've visited that match what's typed (for ⌘T autocomplete). */
    searchHistory(query: string): Promise<HistoryHit[]>;
    /** A W4 shortcut (⌘T, ⌘K, ⌘L…) pressed while a website had focus. */
    onShortcut(cb: (shortcut: { key: string; shift: boolean }) => void): () => void;
  };
  /** Your shortcuts you can change (Settings → Shortcuts). Missing on phones. */
  shortcuts?: {
    /** Tells the main process: it catches them while a website has the keyboard, and shows them in the View menu. */
    set(bindings: Bindings): void;
    /** A shortcut pressed while a website had the keyboard, chosen from the View menu, or Esc in a website in W4's full screen. */
    onCommand(cb: (command: UiCommand) => void): () => void;
  };
  /**
   * Native pages (the website you're on, website areas) are drawn above the UI.
   * When the UI draws over them (the undocked sidebar, a menu, a dialog), they
   * step aside and the UI shows their snapshots in their place: web UI over web UI.
   * Missing where pages aren't native views (the UI then hides or shifts them).
   */
  pages?: {
    snapshot(): Promise<PageShot[]>;
    setCovered(on: boolean): void;
    /**
     * A website's title bar is hidden: the page takes the mouse, so the main process
     * watches for the cursor at this zone's top edge (UI px; null: stop) and says so.
     */
    watchTop(zone: { x: number; y: number; width: number } | null): void;
    onTopEdge(cb: () => void): () => void;
  };
  /**
   * Room layouts' website areas: one page per area (key), drawn where the area is.
   * Locked (you follow the editors): the page can't be navigated from inside it.
   * Missing on builds without native support (the area offers to open the site instead).
   */
  /** Websites' own windows (window.open with a size…), shown as a popup over W4. Missing on phones. */
  popups?: PopupsBridge;
  /** W4 Passwords (Settings → Passwords, save offers, the address bar's key). Missing where there's no vault yet (phones). */
  passwords?: PasswordsBridge;
  /** App AI: your own model. The key stays in the main process (desktop) or the bridge (phones). */
  ai?: AiBridge;
  /** Import from Chrome, Dia, Arc… (macOS desktop). */
  browserImport?: BrowserImportBridge;
  areaViews?: {
    open(key: string, url: string, workspace: string, locked: boolean): void;
    load(key: string, url: string): void;
    setLocked(key: string, locked: boolean): void;
    setBounds(key: string, rect: Rect | null): void;
    command(key: string, cmd: OldWebCommand): void;
    close(key: string): void;
    onUpdate(cb: (u: AreaViewUpdate) => void): () => void;
    /** A locked page tried to go somewhere (a link, a new window). */
    onBlocked(cb: (b: { key: string; url: string }) => void): () => void;
  };
}
