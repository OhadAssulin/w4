// Summarize selected text: inside one message, across several (who wrote what, with citations), a whole
// message (phones' long-press), or a website selection (the page's right-click menu, from the main process).

import { buildTranscript, MAX_SELECTION_CHARS, type AiTask } from "@w4/ai";
import type { MessageItem } from "@/core/types";
import { useRooms } from "@/stores/rooms";
import { useTimeline } from "@/stores/timeline";
import { openCard } from "./cards";
import type { SelectedPart } from "./selection";

const roomName = (roomId: string) => useRooms.getState().rooms[roomId]?.name ?? "this conversation";
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function messageById(roomId: string, eventId: string): MessageItem | undefined {
  const t = useTimeline.getState().byRoom[roomId];
  const all = [...(t?.items ?? []), ...Object.values(t?.threads ?? {}).flat()];
  return all.find((i): i is MessageItem => i.kind === "message" && i.id === eventId);
}

function cut(text: string): { text: string; truncated: boolean } {
  return text.length > MAX_SELECTION_CHARS ? { text: text.slice(0, MAX_SELECTION_CHARS), truncated: true } : { text, truncated: false };
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Text selected inside one message, or the whole message. */
export function summarizeMessageText(roomId: string, eventId: string, text: string, anchor: { x: number; y: number } | null, whole = false): void {
  const item = messageById(roomId, eventId);
  const { text: body, truncated } = cut(text);
  const task: AiTask = {
    kind: "summarize-text", text: body, truncated,
    source: { kind: "messages", room: roomName(roomId), senders: item ? [item.senderName] : null },
  };
  openCard({ title: "Summary", scope: whole ? "this message" : "the selection", roomId, threadRoot: item?.threadRoot ?? null, task, marker: "summary", anchor });
}

/** A selection across several messages: a transcript, so the summary keeps who wrote what and cites them. */
export function summarizeMessages(roomId: string, parts: SelectedPart[], anchor: { x: number; y: number } | null): void {
  const messages = parts.flatMap((p) => {
    const item = messageById(roomId, p.eventId);
    return item ? [{ id: p.eventId, sender: item.senderName, ts: item.ts, text: p.text }] : [];
  });
  const { lines, refs } = buildTranscript(messages, { timeZone: timeZone() });
  const { text, truncated } = cut(lines.join("\n"));
  const task: AiTask = {
    kind: "summarize-text", text, truncated,
    source: { kind: "messages", room: roomName(roomId), senders: [...new Set(messages.map((m) => m.sender))] },
  };
  const threadRoot = messageById(roomId, parts[0]!.eventId)?.threadRoot ?? null;
  openCard({ title: "Summary", scope: plural(messages.length, "message"), roomId, threadRoot, refs, task, marker: "summary", anchor });
}

/** A website selection (the page's right-click menu): the text, the page's title and address. */
export function summarizePage(sel: { text: string; title: string; url: string }): void {
  const { text, truncated } = cut(sel.text);
  let host = sel.url;
  try {
    host = new URL(sel.url).host;
  } catch {
    // keep the raw address
  }
  const task: AiTask = { kind: "summarize-text", text, truncated, source: { kind: "page", title: sel.title || null, url: sel.url || null } };
  openCard({ title: "Summary", scope: `a selection on ${host}`, roomId: null, task, marker: "summary", anchor: null });
}
