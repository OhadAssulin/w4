// Native notifications for messages that arrive while you're elsewhere,
// following the Settings → Notifications choices and muted conversations.
import type { MatrixEvent, Room } from "matrix-js-sdk";
import type { NotifyPayload } from "../../../../shared/ipc";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { bridge } from "../config";
import { mentionsUser } from "../mentions";
import { notificationText, shouldNotify, type NotifyContext } from "../notify-policy";
import { notifyPrefs } from "../preferences";
import { wirePushPrefs } from "../push-prefs";
import type { LastEvent } from "../types";
import { mx } from "./client";
import { sendText } from "./messages";
import { brandName } from "../brand";

const recent = new Set<string>();
/** What was sent to the OS lately (the harness checks this). */
export const sentNotifications: NotifyPayload[] = [];

function show(payload: NotifyPayload): void {
  sentNotifications.push(payload);
  if (sentNotifications.length > 50) sentNotifications.shift();
  bridge.notify(payload);
}

export function notifyIfNeeded(room: Room, preview: LastEvent, ev: MatrixEvent): void {
  const id = ev.getId() ?? "";
  if (recent.has(id)) return;
  const ui = useUi.getState();
  const summary = useRooms.getState().rooms[room.roomId];
  const ctx: NotifyContext = {
    kind: summary?.kind ?? "group",
    roomName: room.name || summary?.name || brandName(),
    preview,
    mentionsMe: mentionsUser(ev.getContent(), mx().getSafeUserId()),
    muted: summary?.muted ?? false,
    viewing: ui.view.type === "room" && ui.view.roomId === room.roomId,
    focused: ui.focused,
    ageMs: Date.now() - ev.getTs(),
    now: Date.now(),
  };
  const prefs = notifyPrefs();
  if (!shouldNotify(prefs, ctx)) return;
  recent.add(id);
  if (recent.size > 500) recent.clear();
  const text = notificationText(prefs, ctx, brandName());
  show({ ...text, roomId: room.roomId, silent: !prefs.sound, replyable: prefs.preview !== "none" && preview.kind !== "call" });
}

/** What Settings → "Send a test notification" shows. */
export function testNotification(): void {
  const prefs = notifyPrefs();
  show({
    title: brandName(),
    body: prefs.preview === "full" ? "Notifications are on. This is what a new message looks like." : "New message",
    roomId: "",
    silent: !prefs.sound,
  });
}

/** Resolves once you're signed in and W4 is up (a reply can arrive while it's still starting). */
function whenReady(timeoutMs = 120_000): Promise<void> {
  if (useSession.getState().phase === "ready") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error("not signed in"));
    }, timeoutMs);
    const off = useSession.subscribe((s) => {
      if (s.phase !== "ready") return;
      clearTimeout(timer);
      off();
      resolve();
    });
  });
}

/** Replies typed into a notification go to its conversation; opening a conversation clears its notifications. */
export function wireNotifications(): () => void {
  const offReply = bridge.onNotificationReply(({ roomId, text }) => {
    if (!roomId) return;
    void whenReady()
      .then(() => sendText(roomId, text))
      .catch(() => useUi.getState().toast("Reply not sent. Check your connection.", "error"));
  });
  let open: string | null = null;
  const offView = useUi.subscribe((s) => {
    const roomId = s.view.type === "room" ? s.view.roomId : null;
    if (roomId && roomId !== open) bridge.clearNotifications(roomId);
    open = roomId;
  });
  // The main process follows these choices for the server's notifications when the UI isn't running.
  const offPush = wirePushPrefs();
  return () => {
    offReply();
    offView();
    offPush();
  };
}
