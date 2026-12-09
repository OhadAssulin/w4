// Sending: text (markdown + mentions), reactions, typing, app calls, approvals. Media: send-media.ts.
import type { Reaction } from "../types";
import { W4, refsOf, type AiGenerated, type ApprovalResponse, type AppCall, type ConvertRequest, type ToolResult } from "@w4/events";
import type { MatrixEvent } from "matrix-js-sdk";
import { appCalls } from "../apps/registry";
import { newCallId } from "../app-calls";
import { looksLikeMarkdown, renderMarkdown } from "../markdown";
import type { AtCandidate } from "../at-menu";
import { keptOnEdit, markdownWithPills, resolveRefs } from "../at-refs";
import { mx } from "./client";
import { sendRaw } from "./raw";

type Content = Record<string, unknown>;

const send = (roomId: string, type: string, content: Content) => sendRaw(roomId, type, content);

/**
 * A text message: markdown, mentions (m.mentions and pills), and what else was
 * picked in the @ menu (apps, an ability) as "w4.refs" for the agents.
 */
export function buildTextContent(text: string, picked: AtCandidate[], roomId = ""): Content {
  const r = resolveRefs(text, picked, roomId);
  const content: Content = { msgtype: "m.text", body: text, "m.mentions": { user_ids: r.userIds } };
  if (r.refs) content[W4.REFS_KEY] = r.refs;
  if (looksLikeMarkdown(text)) {
    content.format = "org.matrix.custom.html";
    content.formatted_body = r.present.length ? markdownWithPills(text, r.present, roomId, renderMarkdown) : renderMarkdown(text);
  } else if (r.html) {
    content.format = "org.matrix.custom.html";
    content.formatted_body = r.html;
  }
  return content;
}

/**
 * `thread`: the root to reply in, and the latest message there (the fallback reply for clients without threads).
 * `generated`: it came from an App AI result (Send to chat), so every client marks it.
 */
export async function sendText(
  roomId: string,
  text: string,
  mentions: AtCandidate[] = [],
  replyTo?: string,
  thread?: { root: string; latest: string },
  generated?: AiGenerated | null,
): Promise<void> {
  const content = buildTextContent(text.trim(), mentions, roomId);
  if (generated) content[W4.AI_GENERATED_KEY] = generated;
  if (thread) content["m.relates_to"] = threadRelation(thread.root, replyTo ?? thread.latest, !replyTo);
  else if (replyTo) content["m.relates_to"] = { "m.in_reply_to": { event_id: replyTo } };
  await send(roomId, "m.room.message", content);
}

/** m.thread relation (with the reply fallback the spec asks for). */
export function threadRelation(root: string, inReplyTo: string, fallingBack: boolean): Record<string, unknown> {
  return { rel_type: "m.thread", event_id: root, is_falling_back: fallingBack, "m.in_reply_to": { event_id: inReplyTo } };
}

/**
 * WhatsApp-style: one reaction per person. Picking an emoji replaces any other
 * reaction of mine on that message; picking the same one again removes it.
 */
export async function setMyReaction(roomId: string, eventId: string, key: string, reactions: Reaction[]): Promise<void> {
  const mine = reactions.filter((r) => r.mine && r.myEventId);
  const same = mine.find((r) => r.key === key);
  await Promise.all(mine.filter((r) => r.key !== key).map((r) => mx().redactEvent(roomId, r.myEventId as string)));
  if (same) await mx().redactEvent(roomId, same.myEventId as string);
  else await send(roomId, "m.reaction", { "m.relates_to": { rel_type: "m.annotation", event_id: eventId, key } });
}

export async function redact(roomId: string, eventId: string): Promise<void> {
  await mx().redactEvent(roomId, eventId);
}

/** An edit keeps the message's mentions and refs that are still in its text, plus anything picked while editing. */
export async function editText(roomId: string, eventId: string, text: string, picked: AtCandidate[] = []): Promise<void> {
  const next = buildTextContent(text, picked, roomId);
  const original = mx().getRoom(roomId)?.findEventById(eventId)?.getContent() ?? {};
  const oldIds = (original["m.mentions"] as { user_ids?: unknown } | undefined)?.user_ids;
  const kept = keptOnEdit(text, { userIds: Array.isArray(oldIds) ? oldIds.filter((x): x is string => typeof x === "string") : [], refs: refsOf(original) }, resolveRefs(text, picked, roomId));
  next["m.mentions"] = { user_ids: kept.userIds };
  if (kept.refs) next[W4.REFS_KEY] = kept.refs;
  else delete next[W4.REFS_KEY];
  await send(roomId, "m.room.message", {
    msgtype: "m.text",
    body: `* ${text}`,
    "m.new_content": next,
    "m.relates_to": { rel_type: "m.replace", event_id: eventId },
  });
}

export function retry(roomId: string, eventKey: string): void {
  const room = mx().getRoom(roomId);
  const ev = room?.getLiveTimeline().getEvents().find((e: MatrixEvent) => (e.getTxnId() ?? e.getId()) === eventKey);
  if (room && ev) void mx().resendEvent(ev, room);
}

export function discardFailed(roomId: string, eventKey: string): void {
  const room = mx().getRoom(roomId);
  const ev = room?.getLiveTimeline().getEvents().find((e: MatrixEvent) => (e.getTxnId() ?? e.getId()) === eventKey);
  if (ev) mx().cancelPendingEvent(ev);
}

let typingTimer: ReturnType<typeof setTimeout> | undefined;
let typingRoom: string | null = null;
// In order: a "stopped" that overtakes "typing" would leave others seeing us type.
let typingChain: Promise<unknown> = Promise.resolve();
const sendTypingInOrder = (roomId: string, on: boolean) => {
  typingChain = typingChain.then(() => mx().sendTyping(roomId, on, on ? 6000 : 0)).catch(() => undefined);
};

export function setTyping(roomId: string, typing: boolean): void {
  clearTimeout(typingTimer);
  if (typing) {
    if (typingRoom !== roomId) sendTypingInOrder(roomId, true);
    typingRoom = roomId;
    typingTimer = setTimeout(() => setTyping(roomId, false), 5000);
  } else if (typingRoom) {
    sendTypingInOrder(typingRoom, false);
    typingRoom = null;
  }
}

/** App → agent tool call. Resolves when the agent's w4.app.result arrives (30 s timeout). */
export async function callAppTool(roomId: string, appEventId: string, agent: string, name: string, args: Content): Promise<ToolResult> {
  const callId = newCallId();
  const wait = appCalls.wait(callId, appEventId);
  const call: AppCall = { appEventId, callId, agent, name, arguments: args };
  try {
    await send(roomId, W4.APP_CALL, call as unknown as Content);
  } catch (err) {
    appCalls.fail(callId, new Error("Couldn't reach the conversation. Check your connection."));
    void err;
  }
  return wait;
}

export async function respondToApproval(roomId: string, requestId: string, decision: ApprovalResponse["decision"], note?: string): Promise<void> {
  const content: ApprovalResponse = { requestId, decision, ...(note ? { note } : {}) };
  await send(roomId, W4.APPROVAL_RESPONSE, content as unknown as Content);
}

/** "Convert to inline UI": asks the agent to turn one of its messages into a UI (it answers with an app that takes the message's place). */
export async function requestConvert(roomId: string, agent: string, target: string): Promise<void> {
  const content: ConvertRequest = { agent, target, requestId: newCallId() };
  await send(roomId, W4.CONVERT_REQUEST, content as unknown as Content);
}
