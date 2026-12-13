import { BrowserWindow, screen, session } from "electron";
import { join } from "node:path";
import { IPC } from "../shared/ipc";
import { desktopConfig, rendererUrl } from "./config";
import { hardenUi, uiCsp } from "./security";
import { restoreBounds, trackBounds } from "./window-state";
import { brandName } from "./brand";

const here = import.meta.dirname;

export function createMainWindow(): BrowserWindow {
  const config = desktopConfig();
  // W4_HARNESS_SIDE=left|right shows a harness window on that half of the screen (watch mode).
  const side = config.harness ? process.env.W4_HARNESS_SIDE : undefined;
  const visibleHarness = side === "left" || side === "right";
  const bounds = visibleHarness ? halfScreen(side) : config.harness ? { width: 1440, height: 900 } : restoreBounds();
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 640,
    show: false,
    paintWhenInitiallyHidden: true,
    title: brandName(),
    backgroundColor: "#fbfafc",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 20, y: 18 },
    webPreferences: {
      preload: join(here, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
      additionalArguments: [`--w4-config=${encodeURIComponent(JSON.stringify(config))}`],
    },
  });
  hardenUi(win.webContents);
  if (!config.harness) trackBounds(win);
  if (config.dev) applyDevCsp(uiCsp(config, true));
  win.once("ready-to-show", () => {
    if (!config.harness || visibleHarness) win.show();
  });
  win.on("focus", () => win.webContents.send(IPC.focus, true));
  win.on("blur", () => win.webContents.send(IPC.focus, false));
  win.on("enter-full-screen", () => win.webContents.send(IPC.windowFullScreenChanged, true));
  win.on("leave-full-screen", () => win.webContents.send(IPC.windowFullScreenChanged, false));
  void win.loadURL(rendererUrl());
  return win;
}

function halfScreen(side: "left" | "right") {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.max(960, Math.floor(area.width / 2));
  const x = side === "left" ? area.x : area.x + area.width - width;
  return { x, y: area.y, width, height: Math.max(640, area.height) };
}

/** In development the UI comes from Vite; attach a CSP header to its responses. */
function applyDevCsp(csp: string): void {
  const origin = new URL(process.env.ELECTRON_RENDERER_URL ?? "http://localhost").origin;
  session.defaultSession.webRequest.onHeadersReceived({ urls: [`${origin}/*`] }, (details, cb) => {
    const headers = { ...details.responseHeaders, "Content-Security-Policy": [csp] };
    cb({ responseHeaders: details.resourceType === "mainFrame" ? headers : details.responseHeaders });
  });
}
