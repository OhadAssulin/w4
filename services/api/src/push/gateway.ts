// The Matrix Push Gateway API's request (what Synapse POSTs to
// /_matrix/push/v1/notify) and what a device receives from it. Pure (unit tested).
// Message text only comes through for unencrypted rooms: in W4's encrypted rooms
// Synapse has ciphertext, so the device shows who wrote, not what.
import { z } from "zod";

/** The app id W4's Mac app registers its pusher with. */
export const MAC_APP_ID = "chat.w4.mac";

const Device = z.looseObject({
  app_id: z.string(),
  pushkey: z.string(),
  tweaks: z.looseObject({ highlight: z.boolean().optional() }).optional(),
});

export const NotifyRequest = z.object({
  notification: z.looseObject({
    event_id: z.string().optional(),
    room_id: z.string().optional(),
    type: z.string().optional(),
    sender: z.string().optional(),
    sender_display_name: z.string().nullable().optional(),
    room_name: z.string().nullable().optional(),
    room_alias: z.string().nullable().optional(),
    prio: z.enum(["high", "low"]).optional(),
    content: z.unknown().optional(),
    counts: z.looseObject({ unread: z.number().int().optional(), missed_calls: z.number().int().optional() }).optional(),
    devices: z.array(Device).max(100),
  }),
});
export type NotifyRequest = z.infer<typeof NotifyRequest>;

/** What a device gets for one notification. Count-only pushes (a read elsewhere) carry just `unread`. */
export interface DevicePush {
  eventId: string | null;
  roomId: string | null;
  type: string | null;
  sender: string | null;
  senderName: string | null;
  roomName: string | null;
  unread: number | null;
  /** Synapse's push rules marked it as mentioning you (only seen in unencrypted rooms). */
  highlight: boolean;
  /** The message text, when Synapse could read it (unencrypted rooms). */
  body: string | null;
  /** Someone invited you to a conversation. */
  invite: boolean;
}

const MAX_BODY = 500;
const text = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

function plainBody(type: string | undefined, content: unknown): string | null {
  if (type !== "m.room.message" || !content || typeof content !== "object") return null;
  return text((content as { body?: unknown }).body, MAX_BODY);
}

function isInvite(type: string | undefined, content: unknown): boolean {
  return type === "m.room.member" && !!content && typeof content === "object" && (content as { membership?: unknown }).membership === "invite";
}

/** The push for one device of a notification. */
export function devicePush(req: NotifyRequest, highlight: boolean): DevicePush {
  const n = req.notification;
  return {
    eventId: n.event_id ?? null,
    roomId: n.room_id ?? null,
    type: n.type ?? null,
    sender: n.sender ?? null,
    senderName: text(n.sender_display_name),
    roomName: text(n.room_name) ?? text(n.room_alias),
    unread: n.counts?.unread ?? null,
    highlight,
    body: plainBody(n.type, n.content),
    invite: isInvite(n.type, n.content),
  };
}

/** The devices W4 can deliver to (the Mac app's pusher); anything else is rejected so Synapse drops it. */
export function splitDevices(req: NotifyRequest): { ours: { pushkey: string; highlight: boolean }[]; foreign: string[] } {
  const ours: { pushkey: string; highlight: boolean }[] = [];
  const foreign: string[] = [];
  for (const d of req.notification.devices) {
    if (d.app_id === MAC_APP_ID) ours.push({ pushkey: d.pushkey, highlight: d.tweaks?.highlight === true });
    else foreign.push(d.pushkey);
  }
  return { ours, foreign };
}
