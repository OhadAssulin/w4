// Graceful quit: give the UI a moment to finish sending messages before the
// process exits, so a message sent right before ⌘Q is never lost.
import { app, ipcMain, type BrowserWindow } from "electron";
import { IPC } from "../shared/ipc";

const MAX_WAIT_MS = 10_000;

export function installQuitFlush(getWindow: () => BrowserWindow | null): void {
  let flushed = false;
  let flushing = false;
  app.on("before-quit", (event) => {
    const win = getWindow();
    if (flushed || !win || win.isDestroyed()) return;
    event.preventDefault();
    if (flushing) return;
    flushing = true;
    const done = () => {
      ipcMain.removeListener(IPC.quitReady, onReady);
      clearTimeout(timer);
      flushed = true;
      app.quit();
    };
    const onReady = (e: Electron.IpcMainEvent) => {
      if (e.sender === win.webContents) done();
    };
    const timer = setTimeout(done, MAX_WAIT_MS);
    ipcMain.on(IPC.quitReady, onReady);
    win.webContents.send(IPC.beforeQuit);
  });
}
