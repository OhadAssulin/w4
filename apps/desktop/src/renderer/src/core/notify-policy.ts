// Whether a new message notifies, and what the notification says. Pure (unit tested).
import type { NotifyPrefs } from "./preferences";
import { previewText } from "./room-model";
import type { LastEvent, RoomKind } from "./types";

export interface NotifyContext {
  kind: RoomKind;
  roomName: string;
  preview: LastEvent;
  /** The message @mentions me. */
  mentionsMe: boolean;
  /** I muted this conversation. */
  muted: boolean;
  /** The conversation is open… */
  viewing: boolean;
  /** …and W4 is the focused app. */
  focused: boolean;
  /** How old the message is when it arrives (late history doesn't notify). */
  ageMs: number;
  now: number;
}

const MAX_AGE_MS = 120_000;
const isApproval = (p: LastEvent) => p.kind === "approval" || p.kind === "spend";

export function isPaused(prefs: NotifyPrefs, now: number): boolean {
  return prefs.pausedUntil !== null && prefs.pausedUntil > now;
}

export function shouldNotify(prefs: NotifyPrefs, ctx: NotifyContext): boolean {
  const p = ctx.preview;
  if (!prefs.enabled || p.isMine || p.kind === "membership" || isPaused(prefs, ctx.now)) return false;
  if (ctx.ageMs > MAX_AGE_MS || (ctx.viewing && ctx.focused)) return false;
  // Approval requests are addressed to you: they notify even in muted conversations.
  if (isApproval(p)) return prefs.approvals;
  if (ctx.muted) return false;
  if (p.kind === "call") return prefs.calls;
  switch (ctx.kind) {
    case "dm":
      return prefs.direct;
    case "agent":
      return prefs.agents;
    default:
      return prefs.groups === "all" || (prefs.groups === "mentions" && ctx.mentionsMe);
  }
}

export interface NotificationText {
  title: string;
  subtitle?: string;
  body: string;
}

export function notificationText(prefs: NotifyPrefs, ctx: NotifyContext): NotificationText {
  const p = ctx.preview;
  const oneToOne = ctx.kind === "dm" || ctx.kind === "agent";
  if (prefs.preview === "none") return { title: "W4", body: isApproval(p) ? "Something needs your approval" : "New message" };
  const title = isApproval(p) ? "Needs your approval" : p.senderName || ctx.roomName || "W4";
  const subtitle = oneToOne ? undefined : ctx.roomName || undefined;
  if (prefs.preview === "sender") {
    return { title, subtitle, body: isApproval(p) ? `From ${p.senderName}` : p.kind === "call" ? "Calling…" : "New message" };
  }
  // Full preview: the sidebar's line without "Name:", which is already the title.
  const body = previewText({ ...p, isMine: false }, [], false) || "New message";
  return { title, subtitle, body: isApproval(p) ? `${p.senderName}: ${body.replace(/^Needs your approval · /, "")}` : body };
}

/** "Until 9:30" / "Until tomorrow, 8:00": when a pause ends. */
export function pauseLabel(until: number, now: number): string {
  const d = new Date(until);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return new Date(now).toDateString() === d.toDateString() ? `Until ${time}` : `Until tomorrow, ${time}`;
}

/** The next 8:00 local time after `now`. */
export function tomorrowMorning(now: number): number {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}
