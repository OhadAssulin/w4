// What a push from the server becomes on this Mac, and when W4 keeps running in the
// menu bar after you quit it. Pure (unit tested).
// The server only knows who wrote where: W4's rooms are end-to-end encrypted, so a
// push from one says "New message". While W4's window is up, the UI shows its own,
// decrypted notification instead and these are skipped (service.ts).
import { z } from "zod";
import type { NotifyPayload } from "../../shared/ipc";

/** What the server's gateway sends this device (services/api/src/push/gateway.ts). */
export const DevicePushSchema = z.object({
  eventId: z.string().max(255).nullable(),
  roomId: z.string().max(255).nullable(),
  type: z.string().max(255).nullable(),
  sender: z.string().max(255).nullable(),
  senderName: z.string().max(200).nullable(),
  roomName: z.string().max(200).nullable(),
  unread: z.number().int().nullable(),
  highlight: z.boolean(),
  body: z.string().max(500).nullable(),
  invite: z.boolean(),
});
export type DevicePush = z.infer<typeof DevicePushSchema>;

const Kind = z.enum(["dm", "group", "activity", "agent"]);
const RoomId = z.string().min(1).max(255);

/** The UI's notification choices (Settings → Notifications), for when it isn't running. */
export const PushPrefsSchema = z.object({
  enabled: z.boolean(),
  preview: z.enum(["full", "sender", "none"]),
  sound: z.boolean(),
  direct: z.boolean(),
  groups: z.enum(["all", "mentions", "off"]),
  agents: z.boolean(),
  pausedUntil: z.number().nullable(),
  muted: z.array(RoomId).max(5000),
  kinds: z.record(RoomId, Kind).refine((k) => Object.keys(k).length <= 5000, "too many rooms"),
  /** Keep W4 in the menu bar after you quit it, to show these. */
  keepNotifying: z.boolean(),
});
export type PushPrefs = z.infer<typeof PushPrefsSchema>;

export const DEFAULT_PUSH_PREFS: PushPrefs = {
  enabled: true,
  preview: "full",
  sound: true,
  direct: true,
  groups: "all",
  agents: true,
  pausedUntil: null,
  muted: [],
  kinds: {},
  keepNotifying: true,
};

type Kind = z.infer<typeof Kind>;

/** A room the UI didn't know yet (made after you quit): named ones are groups, the rest one-to-one. */
function kindOf(prefs: PushPrefs, push: DevicePush): Kind {
  return (push.roomId && prefs.kinds[push.roomId]) || (push.roomName ? "group" : "dm");
}

function allowed(prefs: PushPrefs, push: DevicePush, now: number): boolean {
  if (!prefs.enabled || !push.roomId || !push.eventId) return false;
  if (prefs.pausedUntil !== null && prefs.pausedUntil > now) return false;
  if (prefs.muted.includes(push.roomId)) return false;
  if (push.invite) return true;
  switch (kindOf(prefs, push)) {
    case "dm":
      return prefs.direct;
    case "agent":
      return prefs.agents;
    default:
      return prefs.groups === "all" || (prefs.groups === "mentions" && push.highlight);
  }
}

/** The notification for a push, or null when your choices say no (or it's only a count). `app`: the brand's name. */
export function pushNotification(prefs: PushPrefs, push: DevicePush, now: number, app = "W4"): NotifyPayload | null {
  if (!allowed(prefs, push, now)) return null;
  const roomId = push.roomId as string;
  const silent = !prefs.sound;
  if (prefs.preview === "none") return { title: app, body: push.invite ? "New invitation" : "New message", roomId, silent };
  const sender = push.senderName || "Someone";
  const oneToOne = kindOf(prefs, push) !== "group" && kindOf(prefs, push) !== "activity";
  const subtitle = !oneToOne && push.roomName && push.roomName !== sender ? push.roomName : undefined;
  if (push.invite) return { title: sender, body: push.roomName ? `Invited you to ${push.roomName}` : "Invited you to a conversation", roomId, silent };
  const body = prefs.preview === "full" && push.body ? push.body : "New message";
  return { title: sender, ...(subtitle ? { subtitle } : {}), body, roomId, silent };
}

export interface BackgroundFacts {
  platform: string;
  /** The screenshot harness drives this run. */
  harness: boolean;
  /** Running from Vite's dev server (electron-vite owns the process). */
  devServer: boolean;
  /** W4_BACKGROUND=1: allowed anyway (tests, trying it in development). */
  forced: boolean;
  signedIn: boolean;
  keepNotifying: boolean;
}

/** Whether quitting W4 leaves it in the menu bar, showing the server's notifications. */
export function keepsNotifyingAfterQuit(f: BackgroundFacts): boolean {
  if (f.platform !== "darwin" || !f.signedIn || !f.keepNotifying) return false;
  if (f.forced) return true;
  return !f.harness && !f.devServer;
}

/** The arguments for W4's normal launch from a background one: without the flags, plus a w4:// link to open. */
export function normalLaunchArgs(argv: string[], link?: string): string[] {
  const kept = argv.slice(1).filter((a) => a !== BACKGROUND_FLAG && !a.startsWith(AFTER_FLAG) && !a.startsWith("w4://"));
  return link ? [...kept, link] : kept;
}

/** The arguments for the background launch W4 starts as it quits. */
export function backgroundLaunchArgs(argv: string[], parentPid: number): string[] {
  return [...normalLaunchArgs(argv), BACKGROUND_FLAG, `${AFTER_FLAG}${parentPid}`];
}

export const BACKGROUND_FLAG = "--w4-background";
/** The pid of the W4 that's quitting: the background one waits for it to go. */
export const AFTER_FLAG = "--w4-after=";
