// m.room.message handling: decide whether to respond, build the context,
// run the agent's handlers.
import { W4, agentIdFromMxid, refsOf } from "@w4/events";
import { gateAbility, invokedAbility, type AbilityRegistry, type InvokedAbility } from "../abilities.js";
import type { AgentCore } from "../core.js";
import { MessageContext } from "../context.js";
import { RoomHandle } from "../room/handle.js";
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
  let ability = shouldRespond ? invokedAbility(refs, core.userId, deps.abilities, body) : null;
  if (ability) {
    const allowed = await allowAbility(core, roomId, ability, ev.sender);
    if (allowed === "refused") return;
    if (allowed === "off") ability = null;
  }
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

/**
 * May the sender use this ability? Switched off: it's an ordinary message. Paid and
 * not accepted (or not checkable): a short notice, and nothing runs. A per-use one
 * that's on: the use is counted.
 */
async function allowAbility(core: AgentCore, roomId: string, ability: InvokedAbility, sender: string): Promise<"on" | "off" | "refused"> {
  const install = await core.platform.installation(sender).catch(() => undefined);
  const gate = gateAbility(ability, install);
  if (gate.state === "off") return "off";
  if (gate.state === "on") {
    if (ability.pricing?.type === "usage") await core.platform.recordAbilityUse(ability.name, sender).catch((err: unknown) => core.log.warn("couldn't count an ability use", { ability: ability.name, error: String((err as Error)?.message ?? err) }));
    return "on";
  }
  const text =
    gate.state === "needs_purchase"
      ? `"${ability.name}" costs ${gate.priceLabel}. Turn it on in the Agent Store (${core.displayName} → Abilities) to use it.`
      : `I couldn't check that you've turned "${ability.name}" on. Please try again in a moment.`;
  await new RoomHandle(core, roomId).reply(text, { notice: true });
  core.log.info("ability refused", { ability: ability.name, sender, reason: gate.state });
  return "refused";
}
