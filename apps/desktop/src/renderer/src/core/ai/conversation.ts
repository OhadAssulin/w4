// Summarize a conversation (or a thread) so far, and Catch me up on what you missed (docs/plan/ai/2-summaries.md).
// Both read the history first (history.ts), then send a transcript with refs; long ones go through map-reduce
// in the bridge (@w4/ai's runTask). The card pins under the conversation's header.

import { buildTranscript, type AiTask } from "@w4/ai";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { openCard, updateCard, useAiCards, type Prepared } from "./cards";
import { collectHistory, type HistoryMessage } from "./history";
import { captureReadMarker, dismissCatchUp, useReadMarkers } from "./read-marker";
import { useAi } from "./store";

const CONTEXT_BEFORE = 20;
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const roomName = (roomId: string) => useRooms.getState().rooms[roomId]?.name ?? "this conversation";
const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

/** "Mar 3 – today" */
export function dateRange(from: number, to: number, now = Date.now()): string {
  const day = (ts: number) => new Date(ts).toDateString();
  const fmt = (ts: number) => (day(ts) === day(now) ? "today" : new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" }));
  return day(from) === day(to) ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
}

function unreadableNote(n: number): string | null {
  return n ? `${count(n, "message")} couldn't be read.` : null;
}

function scopeOf(messages: HistoryMessage[]): string {
  const first = messages[0];
  const last = messages.at(-1);
  return first && last ? `${count(messages.length, "message")} · ${dateRange(first.ts, last.ts)}` : "no messages";
}

/** Summarize the conversation (or one of its threads) so far: up to 2,000 messages. */
export function summarizeConversation(roomId: string, threadRoot: string | null = null): void {
  if (!useAi.getState().can("summaries")) return;
  const prepare = async (): Promise<Prepared | null> => {
    const history = await collectHistory(roomId);
    const all = threadRoot ? history.messages.filter((m) => m.id === threadRoot || m.threadRoot === threadRoot) : history.messages;
    // In a thread summary, every line is in the thread: no need to say so.
    const messages = threadRoot ? all.map((m) => ({ ...m, thread: null })) : all;
    if (!messages.length) return null;
    const { lines, refs } = buildTranscript(messages, { timeZone: timeZone() });
    const thread = threadRoot ? (all[0]?.thread ?? all[0]?.text.slice(0, 40) ?? "a thread") : null;
    const task: AiTask = { kind: "summarize-conversation", room: roomName(roomId), thread, count: messages.length, lines, previous: null };
    return { task, refs, scope: scopeOf(messages), note: unreadableNote(history.unreadable), covered: { roomId, until: messages.at(-1)!.ts } };
  };
  openCard({ title: threadRoot ? "Thread summary" : "Summary", scope: "the conversation", roomId, threadRoot, marker: "summary", prepare });
}

/** Messages newer than what the open summary covers (loaded in the timeline): what Update would add. */
export function newSinceCard(): { roomId: string; items: HistoryMessage[] } | null {
  const card = useAiCards.getState().card;
  if (!card?.covered || card.task?.kind !== "summarize-conversation") return null;
  const t = useTimeline.getState().byRoom[card.covered.roomId];
  const items = (t?.items ?? []).flatMap((i): HistoryMessage[] =>
    i.kind === "message" && !i.redacted && i.ts > card.covered!.until && i.status === "sent" && (!card.threadRoot || i.threadRoot === card.threadRoot)
      ? [{ id: i.id, sender: i.senderName, ts: i.ts, text: i.body, threadRoot: i.threadRoot ?? null, mine: i.isMine, mentionsMe: i.mentionsMe }]
      : [],
  );
  return items.length ? { roomId: card.covered.roomId, items } : null;
}

/** Update: only the messages since, with the last summary. */
export function updateSummary(): void {
  const card = useAiCards.getState().card;
  const fresh = newSinceCard();
  if (!card?.task || card.task.kind !== "summarize-conversation" || !fresh) return;
  const firstRef = Math.max(0, ...Object.keys(card.refs).map(Number)) + 1;
  const { lines, refs } = buildTranscript(fresh.items, { timeZone: timeZone(), firstRef });
  const task: AiTask = { ...card.task, count: fresh.items.length, lines, previous: card.answer };
  updateCard({ task, refs, scope: `${card.scope.split(" · ")[0]} + ${count(fresh.items.length, "new message")}`, covered: { roomId: fresh.roomId, until: fresh.items.at(-1)!.ts } });
}

/** Your name, for "For you": the display name others see. */
function myName(roomId: string): string {
  const me = useSession.getState().userId ?? "";
  return useRooms.getState().rooms[roomId]?.members.find((m) => m.userId === me)?.name ?? "me";
}

/** Catch me up: the messages since your read marker, with 20 you'd read before them for context. */
export function catchUp(roomId: string): void {
  if (!useAi.getState().can("catch-up")) return;
  const visit = useReadMarkers.getState().byRoom[roomId];
  const prepare = async (): Promise<Prepared | null> => {
    if (!visit?.marker) return null;
    const history = await collectHistory(roomId, { stopAt: visit.marker, extraBefore: CONTEXT_BEFORE });
    const fresh = history.newCount ?? history.messages.length;
    if (!fresh) return null;
    const split = history.messages.length - fresh;
    const messages = history.messages.map((m, i) => ({ ...m, section: i < split ? ("read" as const) : ("new" as const) }));
    const { lines, refs } = buildTranscript(messages, { timeZone: timeZone() });
    const others = messages.slice(split).filter((m) => !m.mine).length;
    const task: AiTask = { kind: "catch-up", room: roomName(roomId), me: myName(roomId), count: others, lines };
    return { task, refs, scope: count(others, "new message"), note: unreadableNote(history.unreadable) };
  };
  // The chip's job is done once you've asked.
  dismissCatchUp(roomId);
  openCard({ title: "Catch up", scope: visit?.newCount ? count(visit.newCount, "new message") : "what you missed", roomId, marker: "catch-up", prepare });
}

/** From the sidebar or ⌘K: open the conversation (which captures your read marker), then catch up. */
export function openAndCatchUp(roomId: string): void {
  const ui = useUi.getState();
  if (ui.view.type !== "room" || ui.view.roomId !== roomId) ui.go({ type: "room", roomId });
  captureReadMarker(roomId);
  catchUp(roomId);
}
