import { app, Notification, type BrowserWindow } from "electron";
import type { NotifyPayload } from "../shared/ipc";
import { IPC } from "../shared/ipc";

export function showNotification(win: BrowserWindow, payload: NotifyPayload): void {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: payload.title, body: payload.body, silent: false });
  n.on("click", () => {
    if (win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.webContents.send(IPC.notificationClick, payload.roomId);
  });
  n.show();
}

export function setBadge(count: number): void {
  app.setBadgeCount(Math.max(0, Math.min(count, 9999)));
}
