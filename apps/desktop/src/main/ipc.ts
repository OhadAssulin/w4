// IPC handlers. Every payload is validated: the UI is treated as untrusted input.
import { app, ipcMain, shell, type BrowserWindow } from "electron";
import { z } from "zod";
import { ProfileId } from "@w4/vault";
import { IPC } from "../shared/ipc";
import { POPUPS } from "../shared/popups";
import { apiRequest, ApiRequestSchema, SocialStream } from "./api-proxy";
import { desktopConfig } from "./config";
import { isTrustedSender, RectSchema, trustedHandle, type Handle } from "./ipc-guard";
import { clearNotifications, setBadge, showNotification } from "./notifications";
import type { TabManager } from "./oldweb/tabs";
import type { AreaViews } from "./oldweb/area-views";
import { setAddressBarShown } from "./oldweb/context-menu";
import { searchHistory } from "./oldweb/history";
import { registerAppDocument, releaseAppDocument } from "./protocols";
import { isWebUrl } from "./security";
import { saveServer } from "./server-setting";
import { immersiveOf } from "./immersive";
import { setBindings } from "./shortcuts";
import { topEdgeOf } from "./top-edge";
import { clearSession, loadSession, saveSession, StoredSessionSchema } from "./session-store";
import { PushPrefsSchema } from "./push/policy";
import { pushSessionCleared, pushSessionSaved, setPushPrefs } from "./push/service";
import { isW4Server, normalizeServerUrl } from "../shared/server-url";
import type { ServerSetResult } from "../shared/ipc";
import { brandName } from "./brand";

const Domain = z.string().max(253);
const AppDocumentSchema = z.object({
  html: z.string().max(5_000_000),
  connectDomains: z.array(Domain).max(32),
  resourceDomains: z.array(Domain).max(32),
});
const NotifySchema = z.object({
  title: z.string().max(200),
  subtitle: z.string().max(200).optional(),
  body: z.string().max(1000),
  roomId: z.string().max(255),
  silent: z.boolean().optional(),
  replyable: z.boolean().optional(),
});
/** Where a page is drawn, or null when it's hidden. */
const MaybeRect = RectSchema.nullable();
const TabId = z.number().int().positive();
const Input = z.string().min(1).max(4096);
const Command = z.enum(["back", "forward", "reload", "stop"]);
/** A profile id (custom profiles too). */
const Workspace = ProfileId;

/** A room layout's area: "<room id>/<area id>". */
const AreaKey = z.string().min(3).max(400);
const WebUrl = z.string().max(4096).refine((u) => isWebUrl(u), "not a web page");
const Coord = z.number().finite().min(-100_000).max(100_000);
const TopZone = z.object({ x: Coord, y: Coord, width: Coord.nonnegative() }).nullable();

export function registerIpc(win: BrowserWindow, tabs: TabManager, areas: AreaViews): void {
  const handle = trustedHandle(win);
  const on = (channel: string, fn: (arg: unknown) => void) =>
    ipcMain.on(channel, (e, arg) => {
      if (!isTrustedSender(win, e)) return;
      try {
        fn(arg);
      } catch (err) {
        console.warn(`[ipc] rejected ${channel}:`, (err as Error).message);
      }
    });

  const apiBase = desktopConfig().apiUrl;
  const stream = new SocialStream(apiBase, win.webContents);
  handle(IPC.apiRequest, (_e, arg) => apiRequest(apiBase, ApiRequestSchema.parse(arg) as never));
  on(IPC.apiEventsOpen, (arg) => stream.open(z.string().min(1).max(4096).parse(arg)));
  on(IPC.apiEventsClose, () => stream.close());
  handle(IPC.sessionLoad, () => loadSession());
  // Push from the server follows the session: connected once you're signed in, forgotten when you sign out.
  handle(IPC.sessionSave, async (_e, arg) => {
    await saveSession(StoredSessionSchema.parse(arg));
    pushSessionSaved();
  });
  handle(IPC.sessionClear, () => {
    pushSessionCleared();
    clearSession();
  });
  handle(IPC.serverSet, async (_e, arg): Promise<ServerSetResult> => {
    const raw = z.string().max(200).nullable().parse(arg);
    const origin = raw === null ? null : normalizeServerUrl(raw);
    if (raw !== null && !origin) return { ok: false, error: "That doesn't look like a server address." };
    if (origin && !(await isW4Server(origin))) {
      return { ok: false, error: `Couldn't reach a ${brandName()} server at ${origin}. Check the address and that you're on the same network.` };
    }
    saveServer(origin);
    clearSession();
    // In development electron-vite owns the process, so a relaunch would lose the UI server.
    if (desktopConfig().dev) return { ok: true, restart: "manual" };
    app.relaunch();
    setTimeout(() => app.quit(), 100);
    return { ok: true, restart: "auto" };
  });
  handle(IPC.openExternal, async (_e, arg) => {
    const url = Input.parse(arg);
    if (isWebUrl(url)) await shell.openExternal(url);
  });
  handle(IPC.appRegister, (_e, arg) => registerAppDocument(AppDocumentSchema.parse(arg)));
  on(IPC.appRelease, (arg) => releaseAppDocument(Input.parse(arg)));
  on(IPC.notify, (arg) => showNotification(win, NotifySchema.parse(arg)));
  on(IPC.notificationsClear, (arg) => clearNotifications(z.string().max(255).parse(arg)));
  on(IPC.badge, (arg) => setBadge(z.number().int().parse(arg)));
  on(IPC.pushPrefs, (arg) => setPushPrefs(PushPrefsSchema.parse(arg)));
  // W4's full screen: the window leaves full screen afterwards only if it went for it (immersive.ts).
  on(IPC.windowFullScreen, (arg) => immersiveOf(win).set(z.boolean().parse(arg)));
  // Your shortcuts: caught in websites, shown in the View menu (parseBindings keeps only valid ones).
  on(IPC.shortcutsSet, (arg) => setBindings(arg));
  on(IPC.windowTrafficLights, (arg) => process.platform === "darwin" && win.setWindowButtonVisibility(z.boolean().parse(arg)));
  on(IPC.oldWebOpen, (arg) => {
    const { url, workspace } = z.object({ url: Input, workspace: Workspace }).parse(arg);
    tabs.create(url, workspace);
  });
  on(IPC.oldWebAddPinned, (arg) => {
    const { url, title, workspace } = z.object({ url: Input, title: z.string().max(200), workspace: Workspace }).parse(arg);
    tabs.addPinned(url, title, workspace);
  });
  on(IPC.oldWebActivate, (arg) => tabs.activate(TabId.parse(arg)));
  on(IPC.oldWebClose, (arg) => tabs.close(TabId.parse(arg)));
  on(IPC.oldWebPin, (arg) => {
    const { id, pinned } = z.object({ id: TabId, pinned: z.boolean() }).parse(arg);
    tabs.setPinned(id, pinned);
  });
  on(IPC.oldWebResetPin, (arg) => tabs.resetToPinned(TabId.parse(arg)));
  on(IPC.oldWebMove, (arg) => {
    const { id, workspace } = z.object({ id: TabId, workspace: Workspace }).parse(arg);
    tabs.moveTo(id, workspace);
  });
  handle(IPC.oldWebHistory, (_e, arg) => searchHistory(z.string().max(500).parse(arg)));
  on(IPC.oldWebNavigate, (arg) => {
    const { input, workspace } = z.object({ input: Input, workspace: Workspace }).parse(arg);
    tabs.navigate(input, workspace);
  });
  on(IPC.oldWebCommand, (arg) => tabs.command(Command.parse(arg)));
  on(IPC.oldWebReload, (arg) => tabs.reload(TabId.parse(arg)));
  on(IPC.oldWebAddressBar, (arg) => setAddressBarShown(z.boolean().parse(arg)));
  on(IPC.oldWebBounds, (arg) => tabs.setBounds(MaybeRect.parse(arg)));
  registerPages(win, on, handle, tabs, areas);
}

type On = (channel: string, fn: (arg: unknown) => void) => void;

/** Native pages over the UI: covering them for their snapshots, room layouts' website areas, websites' popups. */
function registerPages(win: BrowserWindow, on: On, handle: Handle, tabs: TabManager, areas: AreaViews): void {
  // Websites' own windows (oldweb/popups.ts): where the UI draws the popup's page, and its buttons.
  const PopupId = z.number().int().positive();
  on(POPUPS.open, (arg) => {
    const { url, workspace } = z.object({ url: Input, workspace: Workspace }).parse(arg);
    tabs.popups.openUrl(url, workspace);
  });
  on(POPUPS.bounds, (arg) => tabs.popups.setBounds(MaybeRect.parse(arg)));
  on(POPUPS.command, (arg) => tabs.popups.command(Command.parse(arg)));
  on(POPUPS.close, (arg) => tabs.popups.close(PopupId.parse(arg)));
  on(POPUPS.toTab, (arg) => tabs.popups.toTab(PopupId.parse(arg)));
  handle(POPUPS.snapshot, () => tabs.popups.snapshot());
  // Web UI over web UI: the pages' snapshots for the UI to draw, then they step aside.
  handle(IPC.pagesSnapshot, async () => {
    const [tab, shots] = await Promise.all([tabs.snapshot(), areas.snapshots()]);
    return [...(tab ? [tab] : []), ...shots];
  });
  // A website's title bar is hidden: watch for the cursor at the page's top (top-edge.ts).
  on(IPC.pagesWatchTop, (arg) => topEdgeOf(win).watch(TopZone.parse(arg)));
  on(IPC.pagesCover, (arg) => {
    const covered = z.boolean().parse(arg);
    tabs.setCovered(covered);
    areas.setCovered(covered);
  });
  on(IPC.areaViewOpen, (arg) => {
    const a = z.object({ key: AreaKey, url: WebUrl, workspace: Workspace, locked: z.boolean() }).parse(arg);
    areas.open(a.key, a.url, a.workspace, a.locked);
  });
  on(IPC.areaViewLoad, (arg) => {
    const a = z.object({ key: AreaKey, url: WebUrl }).parse(arg);
    areas.load(a.key, a.url);
  });
  on(IPC.areaViewLock, (arg) => {
    const a = z.object({ key: AreaKey, locked: z.boolean() }).parse(arg);
    areas.setLocked(a.key, a.locked);
  });
  on(IPC.areaViewBounds, (arg) => {
    const a = z.object({ key: AreaKey, rect: MaybeRect }).parse(arg);
    areas.setBounds(a.key, a.rect);
  });
  on(IPC.areaViewCommand, (arg) => {
    const a = z.object({ key: AreaKey, cmd: Command }).parse(arg);
    areas.command(a.key, a.cmd);
  });
  on(IPC.areaViewClose, (arg) => areas.close(AreaKey.parse(arg)));
}
