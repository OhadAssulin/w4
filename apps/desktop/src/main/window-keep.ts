// macOS: closing W4's window hides it (like Slack or WhatsApp), so conversations
// keep syncing and notifications keep coming; the Dock icon brings the same window
// back. Quitting (⌘Q, the Dock's Quit) closes it for real. Elsewhere closing quits.
import { app, type BrowserWindow } from "electron";

export function hideOnClose(win: BrowserWindow): void {
  if (process.platform !== "darwin") return;
  let quitting = false;
  app.on("before-quit", () => {
    quitting = true;
  });
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    // A full-screen window hidden as is leaves an empty space behind: leave full screen first.
    if (win.isFullScreen()) {
      win.once("leave-full-screen", () => win.hide());
      win.setFullScreen(false);
    } else win.hide();
  });
}

/** Brings the window back (Dock icon, a link, a notification), hidden or minimized. */
export function bringBack(win: BrowserWindow): void {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
