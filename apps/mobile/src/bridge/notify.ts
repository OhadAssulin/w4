// Notifications on a phone (the W4Notify plugin: native/NotifyPlugin.swift,
// native/android/.../NotifyPlugin.java): the desktop's notify / setBadge / clear /
// click / reply contract, with the system's notifications. W4 asks for permission
// the first time it has a notification to show (never at launch, before you've
// even signed in); the badge waits until then.
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { NotificationReply, NotifyPayload, W4Bridge } from "../../../desktop/src/shared/ipc";

interface NotifyNative {
  requestPermission(): Promise<{ granted: boolean }>;
  /** Without asking. */
  checkPermission(): Promise<{ granted: boolean }>;
  show(p: NotifyPayload): Promise<void>;
  clear(p: { roomId: string }): Promise<void>;
  setBadge(p: { count: number }): Promise<void>;
  addListener(event: "open", cb: (d: { roomId: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "reply", cb: (d: NotificationReply) => void): Promise<PluginListenerHandle>;
}

const Native = registerPlugin<NotifyNative>("W4Notify");
/** An app built before the plugin existed: no notifications, and nothing breaks. */
const available = () => Capacitor.isPluginAvailable("W4Notify");
// Test builds (the Simulator / emulator harness) never ask: nobody's there to answer, and the alert
// pauses the app. They notify only if notifications were allowed beforehand (host:allow-notifications).
const testBuild = Boolean(import.meta.env.VITE_W4_HARNESS_URL);
let permission: Promise<boolean> | null = null;
const allowed = () =>
  (permission ??= available()
    ? (testBuild ? Native.checkPermission() : Native.requestPermission()).then((r) => r.granted).catch(() => false)
    : Promise.resolve(false));
let badge = 0;

const listen = <T>(event: "open" | "reply", cb: (d: T) => void) => {
  if (!available()) return () => undefined;
  const sub = Promise.resolve()
    .then(() => Native.addListener(event as "open", cb as never))
    .catch(() => null);
  return () => void sub.then((s) => s?.remove());
};

export function notifications(): Pick<W4Bridge, "notify" | "onNotificationClick" | "onNotificationReply" | "clearNotifications" | "setBadge"> {
  return {
    notify: (p) =>
      void allowed().then((ok) => {
        if (!ok) return;
        void Native.show(p).catch(() => undefined);
        void Native.setBadge({ count: badge }).catch(() => undefined);
      }),
    onNotificationClick: (cb) => listen<{ roomId: string }>("open", (d) => cb(d.roomId)),
    onNotificationReply: (cb) => listen<NotificationReply>("reply", cb),
    clearNotifications: (roomId) => void (available() ? Native.clear({ roomId }).catch(() => undefined) : undefined),
    // Only once you've allowed notifications (asking is notify's job).
    setBadge: (count) => {
      badge = count;
      if (permission) void permission.then((ok) => (ok ? Native.setBadge({ count }).catch(() => undefined) : undefined));
    },
  };
}
