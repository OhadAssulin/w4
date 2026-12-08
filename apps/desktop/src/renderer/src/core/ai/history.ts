// A conversation's history for summaries and Catch me up (docs/plan/ai/2-summaries.md). It pages the
// homeserver's /messages backwards with createMessagesRequest, never the live timeline (paginating that one
// scrolls what you see), and decrypts each event itself; events already in memory are reused.
//
// Each message: its latest edit, who sent it, when, the thread it's in and whom it replies to. Files become
// "[photo]" or "[file: plan.pdf]", apps "[app: Trip poll]", approvals and spends one line each. Redacted
// messages and reactions are left out; messages that can't be decrypted are counted.

import { W4 } from "@w4/events";
import type { TranscriptMessage } from "@w4/ai";
import { Direction, MatrixEvent, type IRoomEvent, type Room } from "matrix-js-sdk";
import { attachmentOf } from "@/core/matrix/attachment-content";
import { mx } from "@/core/matrix/client";
import { stripReplyFallback } from "@/core/matrix/content";
import { memberName } from "@/core/matrix/room-adapter";
import { mentionsUser } from "@/core/mentions";

/** Conversations are read up to this many messages back. */
export const HISTORY_CAP = 2000;
const PAGE = 100;

export interface HistoryMessage extends TranscriptMessage {
  /** The thread's root event, when it's in a thread. */
  threadRoot: string | null;
  /** You sent it. */
  mine: boolean;
}

export interface History {
  /** Oldest first. */
  messages: HistoryMessage[];
  /** Messages that couldn't be decrypted ("12 messages couldn't be read"). */
  unreadable: number;
  /** Reached the room's first message (not cut by the cap). */
  complete: boolean;
  /** With `stopAt`: how many of the messages (the last ones) came after it; null when it wasn't reached. */
  newCount: number | null;
}

type Content = Record<string, unknown>;
type Relation = { rel_type?: string; event_id?: string; is_falling_back?: boolean; "m.in_reply_to"?: { event_id?: string } };

const relationOf = (ev: MatrixEvent): Relation | undefined => (ev.getWireContent()["m.relates_to"] ?? ev.getContent()["m.relates_to"]) as Relation | undefined;

/** What a message says, as one line of text, or null when it isn't a message worth a line. */
export function textOf(type: string, content: Content): string | null {
  if (type === W4.APPROVAL_REQUEST) return `[asked for approval: ${String(content.title ?? "")}]`;
  if (type === W4.SPEND) return `[spent: ${String(content.description ?? "")}]`;
  if (type !== "m.room.message") return null;
  if (content.msgtype === W4.APP_MSGTYPE) return `[app: ${String((content["w4.app"] as { title?: unknown } | undefined)?.title ?? "an app")}]`;
  const a = attachmentOf(content);
  if (a) {
    const what = { image: "photo", video: "video", audio: "audio", voice: "voice message", file: `file: ${a.name}` }[a.kind];
    return `[${what}]${a.caption ? ` ${a.caption}` : ""}`;
  }
  return typeof content.body === "string" && content.body.trim() ? stripReplyFallback(content.body) : null;
}

/** An event from /messages, decrypted (or the copy already in memory). */
async function decrypted(room: Room, raw: IRoomEvent): Promise<MatrixEvent> {
  const known = room.findEventById(raw.event_id);
  if (known && !known.isBeingDecrypted()) return known;
  const ev = new MatrixEvent({ ...raw, room_id: room.roomId });
  await mx().decryptEventIfNeeded(ev);
  return ev;
}

/** A short name for a thread: its first message's first words. */
function threadName(byId: Map<string, HistoryMessage>, room: Room, root: string): string {
  const text = byId.get(root)?.text ?? String(room.findEventById(root)?.getContent().body ?? "");
  const words = text.replace(/\s+/g, " ").trim();
  return words.length > 40 ? `${words.slice(0, 38)}…` : words || "a thread";
}

interface Walk {
  room: Room;
  me: string;
  /** Edits seen so far (newer than their originals, so met first going back): original id → its latest content. */
  edits: Map<string, Content>;
  out: HistoryMessage[];
  unreadable: number;
}

function take(w: Walk, ev: MatrixEvent): void {
  if (ev.isRedacted() || ev.isState()) return;
  if (ev.isDecryptionFailure()) {
    w.unreadable++;
    return;
  }
  const rel = relationOf(ev);
  if (rel?.rel_type === "m.replace" && rel.event_id) {
    if (!w.edits.has(rel.event_id)) w.edits.set(rel.event_id, (ev.getContent()["m.new_content"] as Content | undefined) ?? ev.getContent());
    return;
  }
  const id = ev.getId() ?? "";
  const content = w.edits.get(id) ?? ev.getContent();
  const text = textOf(ev.getType(), content);
  if (!text) return;
  const sender = ev.getSender() ?? "";
  // In a thread, the reply link is only a fallback for clients without threads.
  const replyId = rel?.rel_type === "m.thread" && rel.is_falling_back ? undefined : rel?.["m.in_reply_to"]?.event_id;
  const replied = replyId ? w.room.findEventById(replyId) : undefined;
  w.out.push({
    id,
    sender: memberName(w.room, sender),
    ts: ev.getTs(),
    text,
    threadRoot: rel?.rel_type === "m.thread" ? (rel.event_id ?? null) : null,
    replyTo: replied ? memberName(w.room, replied.getSender() ?? "") : null,
    mentionsMe: sender !== w.me && mentionsUser(ev.getContent(), w.me),
    mine: sender === w.me,
  });
}

/**
 * The conversation, newest back to `cap` messages (or the room's start). `stopAt`: an event id (Catch me up's
 * read marker): once it's reached, `extraBefore` more messages are read (context you'd already seen), then it stops.
 */
export async function collectHistory(roomId: string, opts: { cap?: number; stopAt?: string | null; extraBefore?: number } = {}): Promise<History> {
  const c = mx();
  const room = c.getRoom(roomId);
  if (!room) return { messages: [], unreadable: 0, complete: true, newCount: null };
  const cap = opts.cap ?? HISTORY_CAP;
  const w: Walk = { room, me: c.getSafeUserId(), edits: new Map(), out: [], unreadable: 0 };
  let from: string | null = null;
  let newCount: number | null = null;
  let complete = false;
  const done = () => w.out.length >= cap || (newCount !== null && w.out.length >= newCount + (opts.extraBefore ?? 0));
  while (!done()) {
    const page = await c.createMessagesRequest(roomId, from, PAGE, Direction.Backward);
    for (const raw of page.chunk) {
      // The marker itself is read already: what's been taken so far is what's new.
      if (newCount === null && opts.stopAt && raw.event_id === opts.stopAt) newCount = w.out.length;
      take(w, await decrypted(room, raw));
      if (done()) break;
    }
    if (!page.end || page.chunk.length === 0) {
      complete = true;
      break;
    }
    from = page.end;
  }
  const messages = w.out.reverse();
  const byId = new Map(messages.map((m) => [m.id, m]));
  for (const m of messages) if (m.threadRoot) m.thread = threadName(byId, room, m.threadRoot);
  return { messages, unreadable: w.unreadable, complete, newCount };
}
