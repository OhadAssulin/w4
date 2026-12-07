// What the UI's IPC handlers share (main/ipc.ts, passwords/ipc.ts): only the
// W4 UI's own page is heard, and its payloads are validated.
import { ipcMain, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from "electron";
import { z } from "zod";
import { isRendererUrl } from "./config";

/** A rectangle in the window, in CSS pixels. */
export const RectSchema = z.object({ x: z.number().finite(), y: z.number().finite(), width: z.number().min(0), height: z.number().min(0) });

/** True when a message comes from the W4 UI's own page in `win` (not a website, not an app). */
export function isTrustedSender(win: BrowserWindow, e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return e.sender === win.webContents && isRendererUrl(e.senderFrame?.url ?? "");
}

export type Handle = (channel: string, fn: (e: IpcMainInvokeEvent, arg: unknown) => unknown) => void;

/** `ipcMain.handle` that answers the W4 UI only: anyone else gets "untrusted sender". */
export function trustedHandle(win: BrowserWindow): Handle {
  return (channel, fn) =>
    ipcMain.handle(channel, (e, arg) => {
      if (!isTrustedSender(win, e)) throw new Error("untrusted sender");
      return fn(e, arg);
    });
}
