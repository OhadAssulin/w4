import { BrowserWindow, session } from "electron";
import { join } from "node:path";
import { desktopConfig, rendererUrl } from "./config";
import { hardenUi, uiCsp } from "./security";
import { restoreBounds, trackBounds } from "./window-state";

const here = import.meta.dirname;

export function createMainWindow(): BrowserWindow {
  const config = desktopConfig();
  const bounds = config.harness ? { width: 1440, height: 900 } : restoreBounds();
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 640,
    show: false,
    paintWhenInitiallyHidden: true,
    title: "Web4",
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
  if (config.dev) applyDevCsp(uiCsp(config.apiUrl, config.homeserverUrl, true));
  win.once("ready-to-show", () => {
    if (!config.harness) win.show();
  });
  win.on("focus", () => win.webContents.send("window:focus", true));
  win.on("blur", () => win.webContents.send("window:focus", false));
  void win.loadURL(rendererUrl());
  return win;
}

/** In development the UI comes from Vite; attach a CSP header to its responses. */
function applyDevCsp(csp: string): void {
  const origin = new URL(process.env.ELECTRON_RENDERER_URL ?? "http://localhost").origin;
  session.defaultSession.webRequest.onHeadersReceived({ urls: [`${origin}/*`] }, (details, cb) => {
    const headers = { ...details.responseHeaders, "Content-Security-Policy": [csp] };
    cb({ responseHeaders: details.resourceType === "mainFrame" ? headers : details.responseHeaders });
  });
}
