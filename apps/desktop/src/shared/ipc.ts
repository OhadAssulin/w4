// Typed contract between the main process, the preload bridge and the UI.
// Every payload crossing into main is validated there (see main/ipc.ts).

export interface DesktopConfig {
  /** Server picked on the welcome screen; null = this computer (localhost). */
  serverUrl: string | null;
  apiUrl: string;
  homeserverUrl: string;
  /** LiveKit signalling URL for calls. */
  callsUrl: string;
  platform: NodeJS.Platform;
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
}

export interface OldWebState {
  tabs: OldWebTab[];
  activeId: number | null;
}

export type OldWebCommand = "back" | "forward" | "reload" | "stop";

export interface AppDocument {
  html: string;
  connectDomains: string[];
  resourceDomains: string[];
}

export interface ApiRequest {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Path on the Web4 API, e.g. "/me". */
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
  body: string;
  roomId: string;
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
  badge: "badge",
  focus: "window:focus",
  appRegister: "apps:register",
  appRelease: "apps:release",
  oldWebOpen: "oldweb:open",
  oldWebActivate: "oldweb:activate",
  oldWebClose: "oldweb:close",
  oldWebNavigate: "oldweb:navigate",
  oldWebCommand: "oldweb:command",
  oldWebBounds: "oldweb:bounds",
  oldWebUpdate: "oldweb:update",
  apiRequest: "api:request",
  apiEventsOpen: "api:events-open",
  apiEventsClose: "api:events-close",
  apiEvent: "api:event",
  serverSet: "server:set",
} as const;

export type ServerSetResult = { ok: true; restart: "auto" | "manual" } | { ok: false; error: string };

export interface W4Bridge {
  config: DesktopConfig;
  session: {
    load(): Promise<StoredSession | null>;
    save(session: StoredSession): Promise<void>;
    clear(): Promise<void>;
  };
  /** Web4 API calls go through the main process (no CORS, token never in a URL bar). */
  api: {
    request(req: ApiRequest): Promise<ApiResponse>;
    /** Opens the social Server-Sent Events stream; events arrive via onEvent. */
    openEvents(token: string): void;
    closeEvents(): void;
    onEvent(cb: (json: string) => void): () => void;
  };
  /** Switch Web4 server (null = this computer). Signs out and restarts the app. */
  setServer(url: string | null): Promise<ServerSetResult>;
  onDeepLink(cb: (link: DeepLink) => void): () => void;
  /** Runs `cb` (e.g. finish sending messages) before the app quits. */
  onBeforeQuit(cb: () => Promise<unknown>): () => void;
  openExternal(url: string): Promise<void>;
  notify(payload: NotifyPayload): void;
  onNotificationClick(cb: (roomId: string) => void): () => void;
  setBadge(count: number): void;
  onFocusChange(cb: (focused: boolean) => void): () => void;
  apps: {
    /** Serves the document from an isolated w4app:// origin with its own CSP. Returns the URL. */
    register(doc: AppDocument): Promise<string>;
    release(url: string): void;
  };
  oldWeb: {
    open(url?: string): void;
    activate(id: number): void;
    close(id: number): void;
    navigate(input: string): void;
    command(cmd: OldWebCommand): void;
    /** Where the web page should be drawn (CSS px), or null to hide it. */
    setBounds(rect: Rect | null): void;
    onUpdate(cb: (state: OldWebState) => void): () => void;
  };
}
