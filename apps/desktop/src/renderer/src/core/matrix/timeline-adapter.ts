// Room timeline (matrix-js-sdk events) → RoomTimeline (plain data).
import { agentFromStateKey, parseAiGenerated, W4, type AiGenerated, type AppUpdate, type Mandate, type PowerLevelsContent, type Spend } from "@w4/events";
import { EventStatus, EventTimeline, EventType, type MatrixEvent, type Room } from "matrix-js-sdk";
import { callResults, isVideoCall, type CallDecline, type CallPresence } from "../call-history";
import { sanitize } from "../markdown";
import { mentionsUser } from "../mentions";
import { isAgent } from "../identity";
import { reduceAppStates, splitThreads } from "../timeline-model";
import { applyReplacements } from "../convert";
import { appRevisionView } from "../app-revisions";
import type { AppState, ApprovalItem, CallItem, Reaction, RoomTimeline, SendStatus, SiteEvent, TimelineItem } from "../types";
import { attachmentOf } from "./attachment-content";
import {
  parseAgentCapabilities,
  parseAppMessage,
  parseAppUpdate,
  parseApprovalRequest,
  parseApprovalResponse,
  parseMandate,
  parseSpend,
  parseSuggestions,
  parseTopic,
  stripHtmlReplyFallback,
  stripReplyFallback,
} from "./content";
import { agentModesOf, memberName, roomCreators } from "./room-adapter";
import { acceptedSite } from "../layout/layout-names";

function status(ev: MatrixEvent): SendStatus {
  if (ev.status === EventStatus.NOT_SENT || ev.status === EventStatus.CANCELLED) return "failed";
  if (ev.status === null || ev.status === EventStatus.SENT) return "sent";
  return "sending";
}

function reactionsFor(room: Room, ev: MatrixEvent, me: string): Reaction[] {
  const id = ev.getId();
  if (!id) return [];
  const rel = room.relations.getChildEventsForEvent(id, "m.annotation", "m.reaction");
  if (!rel) return [];
  return (rel.getSortedAnnotationsByKey() ?? []).map(([key, events]) => {
    const list = [...events].filter((e) => !e.isRedacted());
    const mineEv = list.find((e) => e.getSender() === me);
    return {
      key,
      count: list.length,
      mine: Boolean(mineEv),
      myEventId: mineEv?.getId() ?? null,
      by: list.map((e) => ({ userId: e.getSender() ?? "", name: memberName(room, e.getSender() ?? "") })),
    };
  }).filter((r) => r.count > 0);
}

/** The relation, whether or not the event is encrypted (relations travel in the clear). */
function relationOf(ev: MatrixEvent): { rel_type?: string; event_id?: string; is_falling_back?: boolean; "m.in_reply_to"?: { event_id?: string } } | undefined {
  return (ev.getWireContent()["m.relates_to"] ?? ev.getContent()["m.relates_to"]) as never;
}

/** Thread root of an event in a thread (m.thread), else undefined. */
export function threadRootOf(ev: MatrixEvent): string | undefined {
  const rel = relationOf(ev);
  return rel?.rel_type === "m.thread" && rel.event_id ? rel.event_id : undefined;
}

function base(room: Room, ev: MatrixEvent, me: string) {
  const sender = ev.getSender() ?? "";
  const member = room.getMember(sender);
  const threadRoot = threadRootOf(ev);
  return {
    ...(threadRoot ? { threadRoot } : {}),
    id: ev.getId() ?? ev.getTxnId() ?? "",
    key: ev.getTxnId() ?? ev.getId() ?? "",
    senderId: sender,
    senderName: memberName(room, sender),
    senderAvatar: member?.getMxcAvatarUrl() ?? null,
    isAgent: isAgent(sender) || ev.getContent()[W4.AGENT_KEY] === true,
    isMine: sender === me,
    ts: ev.getTs(),
    status: status(ev),
  };
}

function messageItem(room: Room, ev: MatrixEvent, me: string): TimelineItem {
  const content = ev.getContent();
  const b = base(room, ev, me);
  const rel = relationOf(ev);
  // In a thread, the reply link is only a fallback for clients without threads: no quote.
  const replyId = rel?.rel_type === "m.thread" && rel.is_falling_back ? undefined : rel?.["m.in_reply_to"]?.event_id;
  const replied = replyId ? room.findEventById(replyId) : undefined;
  const html =
    content.format === "org.matrix.custom.html" && typeof content.formatted_body === "string"
      ? sanitize(stripHtmlReplyFallback(content.formatted_body))
      : null;
  return {
    ...b,
    kind: "message",
    body: stripReplyFallback(String(content.body ?? "")),
    html,
    edited: Boolean(ev.replacingEventId()),
    redacted: ev.isRedacted(),
    notice: content.msgtype === "m.notice",
    replyTo: replyId
      ? {
          id: replyId,
          senderName: replied ? memberName(room, replied.getSender() ?? "") : "",
          body: replied ? stripReplyFallback(String(replied.getContent().body ?? "")) : "",
        }
      : null,
    reactions: reactionsFor(room, ev, me),
    suggestions: parseSuggestions(content),
    attachment: attachmentOf(content),
    mentionsMe: b.senderId !== me && mentionsUser(content, me),
    ...topicOf(content),
    ...generatedOf(content),
  };
}

/** A message sent from an App AI result (ai.w4.generated). */
function generatedOf(content: Record<string, unknown>): { generated?: AiGenerated } {
  const g = parseAiGenerated(content[W4.AI_GENERATED_KEY]);
  return g ? { generated: g } : {};
}

/** A message that starts a topic (w4.topic). */
function topicOf(content: Record<string, unknown>): { topic?: string } {
  const t = parseTopic(content[W4.TOPIC_KEY]);
  return t ? { topic: t.title } : {};
}

function membershipText(room: Room, ev: MatrixEvent, me: string): string | null {
  const content = ev.getContent();
  const prev = ev.getPrevContent();
  const target = ev.getStateKey() ?? "";
  const name = target === me ? "You" : memberName(room, target);
  if (content.membership === "join" && prev.membership !== "join") {
    if (target === me && ev.getSender() === me && room.getCreator() === me) return null;
    return `${name} joined the conversation`;
  }
  if (content.membership === "leave" && prev.membership === "join") return `${name} left the conversation`;
  if (content.membership === "leave" && prev.membership === "invite" && ev.getSender() === target) return `${name} declined the invite`;
  return null;
}

interface Collected {
  sites: Record<string, SiteEvent>;
  updates: AppUpdate[];
  spends: Spend[];
  responses: Map<string, ApprovalItem["response"]>;
  callPresence: CallPresence[];
  callDeclines: CallDecline[];
}

/** Call signalling: notifications become call items; memberships and declines feed their outcome. */
function convertCall(room: Room, ev: MatrixEvent, me: string, acc: Collected): CallItem | null {
  const type = ev.getType();
  const content = ev.getContent();
  const sender = ev.getSender() ?? "";
  if (type === EventType.GroupCallMemberPrefix) {
    acc.callPresence.push({ userId: sender, ts: ev.getTs(), joined: Object.keys(content).length > 0 });
    return null;
  }
  if (type === EventType.RTCDecline) {
    const callId = (content["m.relates_to"] as { event_id?: string } | undefined)?.event_id;
    if (callId) acc.callDeclines.push({ callId, userId: sender });
    return null;
  }
  if (type !== EventType.RTCNotification || ev.isRedacted()) return null;
  const video = isVideoCall(content);
  return { ...base(room, ev, me), kind: "call", video, outcome: "missed", declinedByName: null, durationMs: null, latest: false };
}

function applyCallResults(room: Room, items: TimelineItem[], acc: Collected, me: string): void {
  const calls = items.filter((i): i is CallItem => i.kind === "call");
  if (!calls.length) return;
  const results = callResults(
    calls.map((c) => ({ id: c.id, senderId: c.senderId, ts: c.ts })),
    acc.callPresence,
    acc.callDeclines,
    me,
  );
  for (const c of calls) {
    const r = results.get(c.id);
    if (!r) continue;
    Object.assign(c, {
      outcome: r.outcome,
      durationMs: r.durationMs,
      latest: r.latest,
      declinedByName: r.declinedBy ? (r.declinedBy === me ? "You" : memberName(room, r.declinedBy)) : null,
    });
  }
}

function convert(room: Room, ev: MatrixEvent, me: string, acc: Collected, lastMandateEvent: Map<string, string>): TimelineItem | null {
  const type = ev.getType();
  const content = ev.getContent();
  if (ev.isRelation("m.replace")) return null;
  if (type.startsWith("org.matrix.msc")) return convertCall(room, ev, me, acc);
  // Deleting strips an encrypted event to nothing (its type and content are gone): it was a
  // message, the only encrypted thing people delete (reactions are sent in the clear).
  if (type === "m.room.encrypted" && ev.isRedacted()) return messageItem(room, ev, me);
  if (type === "m.room.encrypted") return { ...base(room, ev, me), kind: "undecryptable" };
  // A failed decryption looks like a message ("** Unable to decrypt **"): show it as locked instead.
  if (ev.isDecryptionFailure()) return { ...base(room, ev, me), kind: "undecryptable", historical: String(ev.decryptionFailureReason ?? "").startsWith("HISTORICAL_MESSAGE") };
  if (type === "m.room.message") {
    if (content.msgtype === W4.APP_MSGTYPE && !ev.isRedacted()) {
      const msg = parseAppMessage(content);
      const replaces = typeof content[W4.REPLACES_KEY] === "string" ? (content[W4.REPLACES_KEY] as string) : undefined;
      const edit = ev.replacingEvent();
      const revision = appRevisionView(content, edit ? { id: edit.getId() ?? "", ts: edit.getTs() } : null, (u) => memberName(room, u));
      if (msg)
        return {
          ...base(room, ev, me),
          kind: "app",
          card: msg["w4.app"],
          reactions: reactionsFor(room, ev, me),
          suggestions: parseSuggestions(content),
          ...(replaces ? { replaces } : {}),
          ...(revision ? { revision } : {}),
        };
    }
    return messageItem(room, ev, me);
  }
  if (type === "m.room.member") {
    const text = membershipText(room, ev, me);
    return text ? { ...base(room, ev, me), kind: "system", text } : null;
  }
  if (type === W4.APP_UPDATE) {
    const u = parseAppUpdate(content);
    if (u) acc.updates.push(u);
    return null;
  }
  if (type === W4.LAYOUT_SITE) {
    // Only from someone who may change the layout (the server checks the layout itself; this is the encrypted part).
    const sender = ev.getSender() ?? "";
    const pl = room.currentState.getStateEvents("m.room.power_levels", "")?.getContent() as PowerLevelsContent | undefined;
    const site = acceptedSite(content, sender, pl, roomCreators(room));
    if (site) acc.sites[ev.getId() ?? ""] = { ...site, sender, senderName: memberName(room, sender), ts: ev.getTs() };
    return null;
  }
  if (type === W4.APPROVAL_RESPONSE) {
    const r = parseApprovalResponse(content);
    const sender = ev.getSender() ?? "";
    if (r) acc.responses.set(r.requestId, { decision: r.decision, by: sender, byName: memberName(room, sender), ts: ev.getTs() });
    return null;
  }
  if (type === W4.APPROVAL_REQUEST) {
    const request = parseApprovalRequest(content);
    return request ? { ...base(room, ev, me), kind: "approval", request, response: null } : null;
  }
  if (type === W4.SPEND) {
    const spend = parseSpend(content);
    if (!spend) return null;
    acc.spends.push(spend);
    return { ...base(room, ev, me), kind: "spend", spend };
  }
  if (type === W4.MANDATE) {
    const key = ev.getStateKey() ?? "";
    return lastMandateEvent.get(key) === ev.getId() ? { ...base(room, ev, me), kind: "mandate", mandateId: key } : null;
  }
  return null;
}

function roomStateList<T>(room: Room, type: string, parse: (c: unknown) => T | null): Array<[string, T]> {
  return room.currentState
    .getStateEvents(type)
    .map((e) => [e.getStateKey() ?? "", parse(e.getContent())] as [string, T | null])
    .filter((x): x is [string, T] => x[1] !== null);
}

export function buildTimeline(room: Room, me: string, paginating: boolean): RoomTimeline {
  const events = room.getLiveTimeline().getEvents();
  const acc: Collected = { sites: {}, updates: [], spends: [], responses: new Map(), callPresence: [], callDeclines: [] };
  const lastMandateEvent = new Map<string, string>();
  for (const ev of events) {
    if (ev.getType() === W4.MANDATE) lastMandateEvent.set(ev.getStateKey() ?? "", ev.getId() ?? "");
  }
  const all: TimelineItem[] = [];
  for (const ev of events) {
    const item = convert(room, ev, me, acc, lastMandateEvent);
    if (item) all.push(item);
  }
  const split = splitThreads(all);
  const threads = split.threads;
  const items = applyReplacements(split.items);
  for (const item of items) {
    if (item.kind === "approval") item.response = acc.responses.get(item.request.requestId) ?? null;
  }
  applyCallResults(room, items, acc, me);
  const initial: Record<string, AppState> = {};
  for (const item of items) {
    if (item.kind === "app" && item.card.initialResult) initial[item.id] = { version: 0, result: item.card.initialResult };
  }
  const mandates: Mandate[] = roomStateList(room, W4.MANDATE, parseMandate).map(([, m]) => m);
  return {
    items,
    canPaginate: room.getLiveTimeline().getPaginationToken(EventTimeline.BACKWARDS) !== null,
    paginating,
    appStates: reduceAppStates(acc.updates, initial),
    mandates,
    spends: acc.spends,
    // Keys may be the agent mxid (written by the agent) or agentStateKey() (written by people).
    agentModes: agentModesOf(room),
    threads,
    sites: acc.sites,
    agentCapabilities: Object.fromEntries(
      roomStateList(room, W4.AGENT_CAPABILITIES, parseAgentCapabilities).map(([k, v]) => [agentFromStateKey(k), v.capabilities]),
    ),
    loaded: true,
  };
}
