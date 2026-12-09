// Reading a room's past: paginate /messages backwards and decrypt.
import { EncryptedRoomEvent, type MatrixClient } from "@vector-im/matrix-bot-sdk";
import { W4, isAgentMxid, refsOf } from "@w4/events";
import type { HistoryEntry, Member } from "../types.js";
import { localpartOf } from "./rooms.js";

export interface RawEvent {
  event_id: string;
  type: string;
  sender: string;
  origin_server_ts: number;
  content: Record<string, unknown>;
  state_key?: string;
  unsigned?: Record<string, unknown>;
}

interface MessagesPage {
  chunk?: RawEvent[];
  end?: string;
}

export async function decryptIfNeeded(client: MatrixClient, roomId: string, ev: RawEvent): Promise<RawEvent | null> {
  if (ev.type !== "m.room.encrypted") return ev;
  if (!client.crypto) return null;
  try {
    const decrypted = await client.crypto.decryptRoomEvent(new EncryptedRoomEvent(ev), roomId);
    return decrypted.raw as RawEvent;
  } catch {
    return null; // sent before we joined, or keys not shared with us
  }
}

/** Yields decrypted events newest → oldest. */
export async function* scanRoom(
  client: MatrixClient,
  roomId: string,
  opts: { pageSize?: number; maxPages?: number } = {},
): AsyncGenerator<RawEvent> {
  let from: string | undefined;
  for (let page = 0; page < (opts.maxPages ?? 4); page++) {
    const qs: Record<string, string | number> = { dir: "b", limit: opts.pageSize ?? 50 };
    if (from) qs.from = from;
    const res = (await client.doRequest("GET", `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages`, qs)) as MessagesPage;
    const chunk = res.chunk ?? [];
    // The page decrypts at once; events still come out in order.
    for (const ev of await Promise.all(chunk.map((raw) => decryptIfNeeded(client, roomId, raw)))) {
      if (ev) yield ev;
    }
    if (!res.end || chunk.length === 0) return;
    from = res.end;
  }
}

function relatesTo(ev: RawEvent): { rel_type?: string; event_id?: string } | undefined {
  return ev.content["m.relates_to"] as { rel_type?: string; event_id?: string } | undefined;
}

function entryFor(ev: RawEvent, myUserId: string, members: Map<string, Member>): HistoryEntry | null {
  if (ev.type !== "m.room.message") return null;
  const c = ev.content;
  const msgtype = String(c.msgtype ?? "");
  const member = members.get(ev.sender);
  const base = {
    eventId: ev.event_id,
    sender: ev.sender,
    senderName: member?.displayName ?? localpartOf(ev.sender),
    isAgent: member?.isAgent ?? (isAgentMxid(ev.sender) || c[W4.AGENT_KEY] === true),
    isMe: ev.sender === myUserId,
    ts: ev.origin_server_ts,
  };
  if (msgtype === W4.APP_MSGTYPE) {
    const card = (c[W4.APP_MSGTYPE] ?? {}) as { instanceId?: string; title?: string; summary?: string };
    return {
      ...base,
      kind: "app",
      body: String(c.body ?? card.title ?? "App"),
      app: { instanceId: String(card.instanceId ?? ""), title: String(card.title ?? ""), summary: String(card.summary ?? "") },
    };
  }
  const kind = msgtype === "m.notice" ? "notice" : msgtype === "m.emote" ? "emote" : msgtype === "m.text" ? "text" : "media";
  const refs = refsOf(c);
  return { ...base, kind, body: String(c.body ?? ""), ...(refs ? { refs } : {}) };
}

/** Pure: turn raw events (any order) into chat history, oldest first, with edits applied. */
export function buildHistory(events: RawEvent[], myUserId: string, members: Member[]): HistoryEntry[] {
  const byId = new Map(members.map((m) => [m.userId, m]));
  const edits = new Map<string, { body: string; ts: number; app?: { title?: string; summary?: string } }>();
  const entries: HistoryEntry[] = [];
  for (const ev of events) {
    const rel = relatesTo(ev);
    if (ev.type === "m.room.message" && rel?.rel_type === "m.replace" && rel.event_id) {
      const nc = ev.content["m.new_content"] as { body?: string; [W4.APP_MSGTYPE]?: { title?: string; summary?: string } } | undefined;
      const prev = edits.get(rel.event_id);
      if (nc?.body !== undefined && (!prev || prev.ts <= ev.origin_server_ts)) edits.set(rel.event_id, { body: nc.body, ts: ev.origin_server_ts, app: nc[W4.APP_MSGTYPE] });
      continue;
    }
    const entry = entryFor(ev, myUserId, byId);
    if (entry) entries.push(entry);
  }
  for (const e of entries) {
    const edit = edits.get(e.eventId);
    if (!edit) continue;
    e.body = edit.body;
    // A changed app: its new title and summary.
    if (e.app && edit.app) e.app = { ...e.app, title: String(edit.app.title ?? e.app.title), summary: String(edit.app.summary ?? e.app.summary) };
  }
  return entries.sort((a, b) => a.ts - b.ts);
}

export async function fetchHistory(client: MatrixClient, roomId: string, myUserId: string, members: Member[], limit = 40): Promise<HistoryEntry[]> {
  const raw: RawEvent[] = [];
  let messages = 0;
  for await (const ev of scanRoom(client, roomId, { pageSize: Math.min(100, limit * 2), maxPages: 3 })) {
    raw.push(ev);
    if (ev.type === "m.room.message" && relatesTo(ev)?.rel_type !== "m.replace" && ++messages >= limit) break;
  }
  return buildHistory(raw, myUserId, members).slice(-limit);
}
