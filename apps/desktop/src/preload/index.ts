// The only bridge between the sandboxed UI and the main process.
// Exposes a minimal, explicit API (no raw ipcRenderer).
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { IPC, type DesktopConfig, type W4Bridge } from "../shared/ipc";
import { AI, type AiBridge } from "../shared/ai";
import { PW, type BrowserImportBridge, type PasswordsBridge } from "../shared/passwords";
import { POPUPS, type PopupsBridge } from "../shared/popups";

function readConfig(): DesktopConfig {
  const arg = process.argv.find((a) => a.startsWith("--w4-config="));
  const raw = arg ? arg.slice("--w4-config=".length) : "";
  return JSON.parse(decodeURIComponent(raw)) as DesktopConfig;
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const passwords: PasswordsBridge = {
  state: () => ipcRenderer.invoke(PW.state),
  onChange: (cb) => subscribe(PW.changed, () => cb()),
  add: (input) => ipcRenderer.invoke(PW.add, input),
  update: (id, patch) => ipcRenderer.invoke(PW.update, { id, patch }),
  remove: (id) => ipcRenderer.invoke(PW.remove, id),
  removeNever: (id) => ipcRenderer.invoke(PW.removeNever, id),
  reveal: (id) => ipcRenderer.invoke(PW.reveal, id),
  copy: (id, what) => ipcRenderer.invoke(PW.copy, { id, what }),
  exportCsv: () => ipcRenderer.invoke(PW.exportCsv),
  onOffers: (cb) => subscribe(PW.offers, cb),
  answerOffer: (id, answer) => ipcRenderer.send(PW.answerOffer, { id, answer }),
  onKeys: (cb) => subscribe(PW.keys, cb),
  openKey: (tabId, rect) => ipcRenderer.send(PW.openKey, { tabId, rect }),
  onManage: (cb) => subscribe(PW.manage, () => cb()),
};

const ai: AiBridge = {
  state: () => ipcRenderer.invoke(AI.state),
  onChange: (cb) => subscribe(AI.changed, cb),
  setEnabled: (on) => ipcRenderer.invoke(AI.setEnabled, on),
  detect: () => ipcRenderer.invoke(AI.detect),
  test: () => ipcRenderer.invoke(AI.test),
  setSource: (source) => ipcRenderer.invoke(AI.setSource, source),
  setKey: (vendor, key) => ipcRenderer.invoke(AI.setKey, { vendor, key }),
  removeKey: (vendor) => ipcRenderer.invoke(AI.removeKey, vendor),
  setModel: (choice) => ipcRenderer.invoke(AI.setModel, choice),
  setPrefs: (patch) => ipcRenderer.invoke(AI.setPrefs, patch),
  noteSeen: (host) => ipcRenderer.invoke(AI.noteSeen, host),
  run: (id, task) => ipcRenderer.send(AI.run, { id, task }),
  cancel: (id) => ipcRenderer.send(AI.cancel, id),
  onEvent: (cb) => subscribe(AI.event, cb),
  onPageAction: (cb) => subscribe(AI.pageAction, cb),
};

/** The count the dock badge was last given. The UI reports it on every update; only a change goes to main. */
let lastBadge: number | undefined;
function setBadge(count: number): void {
  if (count === lastBadge) return;
  lastBadge = count;
  ipcRenderer.send(IPC.badge, count);
}

/** Websites' own windows, shown as popups over W4 (shared/popups.ts). */
const popups: PopupsBridge = {
  onUpdate: (cb) => subscribe(POPUPS.update, cb),
  open: (url, workspace) => ipcRenderer.send(POPUPS.open, { url, workspace }),
  setBounds: (rect) => ipcRenderer.send(POPUPS.bounds, rect),
  command: (cmd) => ipcRenderer.send(POPUPS.command, cmd),
  close: (id) => ipcRenderer.send(POPUPS.close, id),
  toTab: (id) => ipcRenderer.send(POPUPS.toTab, id),
  snapshot: () => ipcRenderer.invoke(POPUPS.snapshot),
};

const browserImport: BrowserImportBridge = {
  detect: () => ipcRenderer.invoke(PW.importDetect),
  run: (plan) => ipcRenderer.invoke(PW.importRun, plan),
  onProgress: (cb) => subscribe(PW.importProgress, cb),
};

const bridge: W4Bridge = {
  config: readConfig(),
  session: {
    load: () => ipcRenderer.invoke(IPC.sessionLoad),
    save: (session) => ipcRenderer.invoke(IPC.sessionSave, session),
    clear: () => ipcRenderer.invoke(IPC.sessionClear),
  },
  api: {
    request: (req) => ipcRenderer.invoke(IPC.apiRequest, req),
    openEvents: (token) => ipcRenderer.send(IPC.apiEventsOpen, token),
    closeEvents: () => ipcRenderer.send(IPC.apiEventsClose),
    onEvent: (cb) => subscribe(IPC.apiEvent, cb),
  },
  setServer: (url) => ipcRenderer.invoke(IPC.serverSet, url),
  onDeepLink: (cb) => {
    const off = subscribe(IPC.deepLink, cb);
    ipcRenderer.send(IPC.deepLinkReady);
    return off;
  },
  onBeforeQuit: (cb) =>
    subscribe(IPC.beforeQuit, () => {
      void Promise.resolve()
        .then(cb)
        .catch(() => undefined)
        .finally(() => ipcRenderer.send(IPC.quitReady));
    }),
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  notify: (payload) => ipcRenderer.send(IPC.notify, payload),
  onNotificationClick: (cb) => subscribe(IPC.notificationClick, cb),
  onNotificationReply: (cb) => subscribe(IPC.notificationReply, cb),
  clearNotifications: (roomId) => ipcRenderer.send(IPC.notificationsClear, roomId),
  setBadge,
  push: {
    setPrefs: (prefs) => ipcRenderer.send(IPC.pushPrefs, prefs),
  },
  onFocusChange: (cb) => subscribe(IPC.focus, cb),
  window: {
    setFullScreen: (on) => ipcRenderer.send(IPC.windowFullScreen, on),
    setTrafficLights: (visible) => ipcRenderer.send(IPC.windowTrafficLights, visible),
    onFullScreenChange: (cb) => subscribe(IPC.windowFullScreenChanged, cb),
  },
  apps: {
    register: (doc) => ipcRenderer.invoke(IPC.appRegister, doc),
    release: (url) => ipcRenderer.send(IPC.appRelease, url),
  },
  oldWeb: {
    open: (url, workspace) => ipcRenderer.send(IPC.oldWebOpen, { url, workspace }),
    activate: (id) => ipcRenderer.send(IPC.oldWebActivate, id),
    close: (id) => ipcRenderer.send(IPC.oldWebClose, id),
    setPinned: (id, pinned) => ipcRenderer.send(IPC.oldWebPin, { id, pinned }),
    addPinned: (url, title, workspace) => ipcRenderer.send(IPC.oldWebAddPinned, { url, title, workspace }),
    moveTo: (id, workspace) => ipcRenderer.send(IPC.oldWebMove, { id, workspace }),
    resetToPinned: (id) => ipcRenderer.send(IPC.oldWebResetPin, id),
    navigate: (input, workspace) => ipcRenderer.send(IPC.oldWebNavigate, { input, workspace }),
    command: (cmd) => ipcRenderer.send(IPC.oldWebCommand, cmd),
    setBounds: (rect) => ipcRenderer.send(IPC.oldWebBounds, rect),
    reload: (id) => ipcRenderer.send(IPC.oldWebReload, id),
    setAddressBarShown: (shown) => ipcRenderer.send(IPC.oldWebAddressBar, shown),
    onAddressBarToggle: (cb) => subscribe(IPC.oldWebAddressBarToggle, () => cb()),
    onUpdate: (cb) => subscribe(IPC.oldWebUpdate, cb),
    searchHistory: (query) => ipcRenderer.invoke(IPC.oldWebHistory, query),
    onShortcut: (cb) => subscribe(IPC.oldWebShortcut, cb),
  },
  shortcuts: {
    set: (bindings) => ipcRenderer.send(IPC.shortcutsSet, bindings),
    onCommand: (cb) => subscribe(IPC.uiCommand, cb),
  },
  pages: {
    snapshot: () => ipcRenderer.invoke(IPC.pagesSnapshot),
    setCovered: (on) => ipcRenderer.send(IPC.pagesCover, on),
    watchTop: (zone) => ipcRenderer.send(IPC.pagesWatchTop, zone),
    onTopEdge: (cb) => subscribe(IPC.pagesTopEdge, () => cb()),
  },
  popups,
  passwords,
  browserImport,
  ai,
  areaViews: {
    open: (key, url, workspace, locked) => ipcRenderer.send(IPC.areaViewOpen, { key, url, workspace, locked }),
    load: (key, url) => ipcRenderer.send(IPC.areaViewLoad, { key, url }),
    setLocked: (key, locked) => ipcRenderer.send(IPC.areaViewLock, { key, locked }),
    setBounds: (key, rect) => ipcRenderer.send(IPC.areaViewBounds, { key, rect }),
    command: (key, cmd) => ipcRenderer.send(IPC.areaViewCommand, { key, cmd }),
    close: (key) => ipcRenderer.send(IPC.areaViewClose, key),
    onUpdate: (cb) => subscribe(IPC.areaViewUpdate, cb),
    onBlocked: (cb) => subscribe(IPC.areaViewBlocked, cb),
  },
};

contextBridge.exposeInMainWorld("w4", bridge);
