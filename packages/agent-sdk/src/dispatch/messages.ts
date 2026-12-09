// m.room.message handling: decide whether to respond, build the context,
// run the agent's handlers.
import { W4, agentIdFromMxid, refsOf } from "@w4/events";
import { invokedAbility, type AbilityRegistry } from "../abilities.js";
import type { AgentCore } from "../core.js";
import { MessageContext } from "../context.js";
import { decideResponse, type AgentLoopGuard } from "../respond.js";
import { localpartOf } from "../matrix/rooms.js";
import type { RawEvent } from "../matrix/history.js";

export type MessageHandler = (ctx: MessageContext) => unknown | Promise<unknown>;

export interface MessageHandlerEntry {
  fn: MessageHandler;
  /** Receive every message, not only the ones addressed to the agent. */
  all: boolean;
}

export interface MessageDeps {
  core: AgentCore;
  handlers: MessageHandlerEntry[];
  abilities: AbilityRegistry;
  loopGuard: AgentLoopGuard;
  isFresh: (ts: number) => boolean;
  onError: (err: unknown, where: string) => void;
  counters: { messages: number };
}

interface Relates {
  rel_type?: string;
  event_id?: string;
  "m.in_reply_to"?: { event_id?: string };
}

async function senderOf(core: AgentCore, roomId: string, eventId: string): Promise<string | null> {
  if (core.sent.has(eventId)) return core.userId;
  try {
    const ev = await core.client.getEvent(roomId, eventId);
    return ev.sender ?? null;
  } catch {
    return null;
  }
}

export function namesFor(userId: string, displayName: string): string[] {
  const id = agentIdFromMxid(userId);
  return [...new Set([displayName, id ?? "", localpartOf(userId)].filter((n) => n.length >= 2))];
}

export async function handleMessage(deps: MessageDeps, roomId: string, ev: RawEvent): Promise<void> {
  const { core } = deps;
  if ((!deps.handlers.length && !deps.abilities.size) || !deps.isFresh(ev.origin_server_ts)) return;
  const c = ev.content;
  const msgtype = String(c.msgtype ?? "");
  if (msgtype === W4.APP_MSGTYPE) return;
  const rel = c["m.relates_to"] as Relates | undefined;
  const isEdit = rel?.rel_type === "m.replace";
  if (isEdit) return;
  const replyToId = rel?.["m.in_reply_to"]?.event_id;
  // Looked up alongside the room (senderOf never rejects).
  const replyTo = replyToId ? senderOf(core, roomId, replyToId) : null;
  const info = await core.rooms.info(roomId);
  const sender = await core.rooms.member(roomId, ev.sender);
  const replyToSender = await replyTo;
  const body = typeof c.body === "string" ? c.body : "";
  const decision = decideResponse({
    myUserId: core.userId,
    // The name its owner gave it here ("Leo") counts as a mention too.
    myNames: [...namesFor(core.userId, core.displayName), ...(info.owner?.name ? [info.owner.name] : [])],
    sender: ev.sender,
    senderIsAgent: sender.isAgent || c[W4.AGENT_KEY] === true,
    isDirect: info.isDirect,
    mode: info.mode,
    msgtype,
    body,
    formattedBody: typeof c.formatted_body === "string" ? c.formatted_body : undefined,
    mentions: c["m.mentions"] as { user_ids?: string[] } | undefined,
    replyToSender,
    isEdit,
    owner: info.owner?.userId,
  });
  let shouldRespond = decision.shouldRespond;
  if (shouldRespond && sender.isAgent && !deps.loopGuard.allow(roomId)) {
    core.log.warn("not answering another agent: loop guard", { room: roomId, sender: ev.sender });
    shouldRespond = false;
  }
  const refs = refsOf(c);
  const ability = shouldRespond ? invokedAbility(refs, core.userId, deps.abilities, body) : null;
  const handlers = deps.handlers.filter((h) => h.all || shouldRespond);
  if (!handlers.length && !ability?.run) return;
  const ctx = new MessageContext(
    core,
    info,
    sender,
    body,
    { eventId: ev.event_id, type: ev.type, ts: ev.origin_server_ts, content: c },
    decision.mentionsMe,
    decision.isReplyToMe,
    shouldRespond,
    { threadRoot: rel?.rel_type === "m.thread" ? rel.event_id : undefined, inReplyTo: ev.event_id },
    { refs, ability },
  );
  if (shouldRespond) deps.counters.messages++;
  core.log.debug("message", { room: roomId, reason: decision.reason, respond: shouldRespond, ...(ability ? { ability: ability.name } : {}) });
  // An ability with its own handler answers it alone (unless it hands it back with false).
  if (ability?.run) {
    let handled: unknown = true;
    try {
      handled = await ability.run(ctx);
    } catch (err) {
      deps.onError(err, `ability ${ability.name}`);
    }
    if (handled !== false) return;
  }
  for (const h of handlers) {
    try {
      await h.fn(ctx);
    } catch (err) {
      deps.onError(err, "onMessage");
    }
  }
}
