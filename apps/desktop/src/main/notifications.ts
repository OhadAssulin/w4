// Native notifications: shown for the renderer, kept alive until clicked or
// closed (an unreferenced Notification can be collected and its click lost),
// cleared when their conversation is opened, with inline reply on macOS.
import { app, Notification, type BrowserWindow } from "electron";
import type { NotifyPayload } from "../shared/ipc";
import { IPC } from "../shared/ipc";

/** Notifications on screen, by conversation. */
const live = new Map<string, Set<Notification>>();

function track(roomId: string, n: Notification): void {
  let set = live.get(roomId);
  if (!set) live.set(roomId, (set = new Set()));
  set.add(n);
  const forget = () => {
    set.delete(n);
    if (!set.size) live.delete(roomId);
  };
  n.once("close", forget);
  n.once("click", forget);
}

function reveal(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

export function showNotification(win: BrowserWindow, payload: NotifyPayload): void {
  // Harness runs (hidden windows, scripted) never put notifications on the real screen.
  if (process.env.W4_SCREENSHOT) return void console.log(`[notify] ${JSON.stringify(payload)}`);
  if (!Notification.isSupported()) return;
  const mac = process.platform === "darwin";
  const n = new Notification({
    title: payload.title,
    ...(payload.subtitle && mac ? { subtitle: payload.subtitle } : {}),
    body: payload.subtitle && !mac ? `${payload.subtitle} · ${payload.body}` : payload.body,
    silent: payload.silent ?? false,
    ...(payload.replyable && mac ? { hasReply: true, replyPlaceholder: "Reply…" } : {}),
  });
  track(payload.roomId, n);
  n.on("click", () => {
    reveal(win);
    if (!win.isDestroyed()) win.webContents.send(IPC.notificationClick, payload.roomId);
  });
  n.on("reply", (_event, reply: string) => {
    const text = reply.trim();
    if (text && !win.isDestroyed()) win.webContents.send(IPC.notificationReply, { roomId: payload.roomId, text });
  });
  n.show();
}

export function clearNotifications(roomId: string): void {
  for (const n of live.get(roomId) ?? []) n.close();
  live.delete(roomId);
}

export function setBadge(count: number): void {
  app.setBadgeCount(Math.max(0, Math.min(count, 9999)));
}
