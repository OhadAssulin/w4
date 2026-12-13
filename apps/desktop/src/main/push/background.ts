// "Keep notifying me after I quit W4" (macOS). Quitting W4 starts a small copy of it
// in the menu bar: no window, no UI, just the server's push stream. Its notifications,
// the menu bar's "Open W4" and opening W4 again all bring the real W4 back (a normal
// launch, at the conversation a notification was about) and end the menu bar copy.
import { spawn } from "node:child_process";
import { app, Menu, Tray } from "electron";
import { brandName, onBrandChange, refreshBrand } from "../brand";
import { desktopConfig } from "../config";
import { findDeepLinkArg } from "../deeplinks";
import { showServerNotification } from "../notifications";
import { loadSession } from "../session-store";
import { AFTER_FLAG, BACKGROUND_FLAG, backgroundLaunchArgs, keepsNotifyingAfterQuit, normalLaunchArgs } from "./policy";
import { currentPushPrefs, pushLog, pushSignedIn, startPush } from "./service";
import { trayIcon } from "./tray-icon";

export const isBackgroundLaunch = (argv = process.argv): boolean => argv.includes(BACKGROUND_FLAG);

/** Normal W4: as it quits, start the menu bar copy if your choices say so. */
export function installKeepNotifying(): void {
  let started = false;
  app.on("will-quit", () => {
    const facts = {
      platform: process.platform,
      harness: Boolean(process.env.W4_SCREENSHOT),
      devServer: Boolean(process.env.ELECTRON_RENDERER_URL),
      forced: process.env.W4_BACKGROUND === "1",
      signedIn: pushSignedIn(),
      keepNotifying: currentPushPrefs().keepNotifying,
    };
    if (started || !keepsNotifyingAfterQuit(facts)) return;
    started = true;
    // Not app.relaunch(): that's how a server switch restarts W4, and it must come back as itself.
    // W4_NOTIFY_LOG=1 (tests): its log lines go where this W4's went.
    const stdio = process.env.W4_NOTIFY_LOG === "1" ? "inherit" : "ignore";
    const child = spawn(process.execPath, backgroundLaunchArgs(process.argv, process.pid), { detached: true, stdio, env: process.env, cwd: process.cwd() });
    child.unref();
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits (up to 15 s) for the quitting W4 to be gone, so its single-instance lock is free. */
async function parentGone(): Promise<void> {
  const pid = Number(process.argv.find((a) => a.startsWith(AFTER_FLAG))?.slice(AFTER_FLAG.length));
  if (!Number.isInteger(pid) || pid <= 0) return;
  for (let i = 0; i < 150; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await sleep(100);
  }
}

let tray: Tray | null = null;

/** Back to the real W4 (optionally at a w4:// link), ending this copy. */
function openW4(link?: string): void {
  if (process.env.W4_BACKGROUND_DRY === "1") return pushLog(`[push] would open W4${link ? ` at ${link}` : ""}`);
  app.relaunch({ args: normalLaunchArgs(process.argv, link) });
  app.exit(0);
}

function done(reason: string): void {
  pushLog(`[push] background: ${reason}`);
  app.exit(0);
}

/** A --w4-background launch: the menu bar copy. */
export async function runInBackground(): Promise<void> {
  await parentGone();
  if (!app.requestSingleInstanceLock()) return done(`${brandName()} is already running`);
  app.on("second-instance", (_e, argv) => openW4(findDeepLinkArg(argv)));
  app.on("open-url", (event, url) => {
    event.preventDefault();
    openW4(url);
  });
  // Opening W4 again (Finder, Spotlight, the Dock) while this runs. Not its own launch's activation.
  let readyAt = Number.POSITIVE_INFINITY;
  app.on("activate", () => Date.now() - readyAt > 2_000 && openW4());
  await app.whenReady();
  readyAt = Date.now();
  app.dock?.hide();
  const session = await loadSession();
  if (!session) return done("not signed in");
  if (!currentPushPrefs().keepNotifying) return done("turned off in Settings");
  // Harness runs keep the real menu bar clean, like they keep notifications off the screen.
  if (!process.env.W4_SCREENSHOT) {
    showTray();
    // The server's brand may have changed since the window last saw it.
    onBrandChange(nameTray);
    void refreshBrand();
  }
  startPush({
    apiUrl: desktopConfig().apiUrl,
    uiAlive: () => false,
    show: (payload) => showServerNotification(payload, () => openW4(`w4://room/${encodeURIComponent(payload.roomId)}`)),
    onSignedOut: () => done("signed out"),
  });
  pushLog(`[push] background: running for ${session.userId} (pid ${process.pid})`);
}

function showTray(): void {
  tray = new Tray(trayIcon());
  nameTray();
}

/** The tray's tooltip and menu, in the brand's name. */
function nameTray(): void {
  const name = brandName();
  tray?.setToolTip(name);
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: `${name} keeps notifying you`, enabled: false },
      { type: "separator" },
      { label: `Open ${name}`, click: () => openW4() },
      { label: `Quit ${name} completely`, click: () => app.exit(0) },
    ]),
  );
}
