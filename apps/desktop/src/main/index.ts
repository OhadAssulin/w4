// W4 desktop main process: window, protocols, deep links, session, tabs.
import { app, BrowserWindow, ipcMain } from "electron";
import { join, resolve } from "node:path";
import type { DeepLink } from "../shared/ipc";
import { IPC } from "../shared/ipc";
import { AI } from "../shared/ai";
import { registerAiIpc } from "./ai/ipc";
import { openAiService } from "./ai/service";
import { setPageAi } from "./oldweb/context-menu";
import { desktopConfig } from "./config";
import { findDeepLinkArg, parseDeepLink } from "./deeplinks";
import { runHarness } from "./harness";
import { registerIpc } from "./ipc";
import { installMenu } from "./menu";
import { installQuitFlush } from "./quit";
import { TabManager } from "./oldweb/tabs";
import { AreaViews } from "./oldweb/area-views";
import { Autofill } from "./passwords/autofill/controller";
import { registerPasswordsIpc } from "./passwords/ipc";
import { handleAppProtocol, handleW4AppProtocol, registerSchemes } from "./protocols";
import { uiCsp } from "./security";
import { installMediaPermissions, useFakeMediaIfAsked } from "./media";
import { createMainWindow } from "./window";
import { bringBack, hideOnClose } from "./window-keep";
import { showNotification } from "./notifications";
import { installKeepNotifying, isBackgroundLaunch, runInBackground } from "./push/background";
import { startPush } from "./push/service";
import { applyBrandToApp, refreshBrand } from "./brand";


if (process.env.W4_USER_DATA) app.setPath("userData", resolve(process.env.W4_USER_DATA));
registerSchemes();
useFakeMediaIfAsked();

const config = desktopConfig();
let win: BrowserWindow | null = null;
let rendererReady = false;
const pendingLinks: DeepLink[] = [];

function deliver(raw: string | undefined): void {
  const link = raw ? parseDeepLink(raw) : null;
  if (!link) return;
  if (win && rendererReady) win.webContents.send(IPC.deepLink, link);
  else pendingLinks.push(link);
  if (win) bringBack(win);
}

if (isBackgroundLaunch()) {
  // W4 kept in the menu bar after you quit it, for the server's notifications (push/background.ts).
  void runInBackground();
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => deliver(findDeepLinkArg(argv)));
  app.on("open-url", (event, url) => {
    event.preventDefault();
    deliver(url);
  });
  if (!config.harness) {
    if (process.defaultApp && process.argv[1]) {
      app.setAsDefaultProtocolClient("w4", process.execPath, [resolve(process.argv[1])]);
    } else {
      app.setAsDefaultProtocolClient("w4");
    }
  }
  void app.whenReady().then(start);
}

function start(): void {
  // Packaged builds get build/icon.icns from electron-builder; in dev, set the Dock icon ourselves.
  if (process.platform === "darwin" && !app.isPackaged) app.dock?.setIcon(join(import.meta.dirname, "../../build/icon.png"));
  installMediaPermissions(config.harness);
  handleAppProtocol(join(import.meta.dirname, "../renderer"), uiCsp(config, false));
  handleW4AppProtocol();
  installMenu(config.dev);
  // The About panel and Dock icon: the saved brand now, the server's once it answers.
  applyBrandToApp();
  void refreshBrand();
  win = createMainWindow();
  hideOnClose(win);
  installQuitFlush(() => win);
  const tabs = new TabManager(win);
  // Restored tabs (pinned sites) appear in the sidebar as soon as the UI is up (and an open popup, after a reload).
  win.webContents.on("did-finish-load", () => {
    tabs.emit();
    tabs.popups.emit();
  });
  // A link opened from a website area's right-click menu: a tab of its own (in the sidebar). Its pages' popups are the tabs'.
  const areas = new AreaViews(win, (url, workspace) => void tabs.create(url, workspace), tabs.popups);
  registerIpc(win, tabs, areas);
  // W4 Passwords: autofill in websites, Settings → Passwords, import from other browsers.
  const autofill = new Autofill(win, tabs, areas);
  registerPasswordsIpc(win, autofill, tabs);
  // App AI: your own model (this Mac's setup or an API key); the keys stay in this process.
  const toUi = (channel: string, payload: unknown) => win && !win.isDestroyed() && win.webContents.send(channel, payload);
  const ai = openAiService({ testing: config.harness || config.dev, onChange: (s) => toUi(AI.changed, s), onEvent: (e) => toUi(AI.event, e) });
  registerAiIpc(win, ai);
  // A website selection's right-click menu offers Summarize while App AI can.
  void ai.then((core) => setPageAi({ canSummarize: () => core.can("summaries"), summarize: (sel) => toUi(AI.pageAction, sel) }));
  ipcMain.on(IPC.deepLinkReady, (e) => {
    if (!win || e.sender !== win.webContents) return;
    rendererReady = true;
    for (const link of pendingLinks.splice(0)) win.webContents.send(IPC.deepLink, link);
  });
  win.webContents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) rendererReady = false;
  });
  win.on("closed", () => {
    win = null;
  });
  // Push from the server (macOS): the UI shows its own notifications while it runs; these cover the rest.
  startPush({
    apiUrl: config.apiUrl,
    uiAlive: () => Boolean(win && !win.isDestroyed() && !win.webContents.isCrashed()),
    show: (payload) => win && !win.isDestroyed() && showNotification(win, payload),
  });
  installKeepNotifying();
  deliver(findDeepLinkArg(process.argv));
  if (config.harness && process.env.W4_SCREENSHOT) void runHarness(win, tabs, process.env.W4_SCREENSHOT, areas, autofill);
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" || config.harness) app.quit();
});

// The Dock icon: the window comes back. start() runs once (protocols and IPC can only be set up once).
app.on("activate", () => {
  if (win && !win.isDestroyed()) bringBack(win);
});
