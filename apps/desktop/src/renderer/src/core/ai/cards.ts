// The private AI card: one open at a time, fed by the bridge's streamed events. Results stay in memory only
// (they're decrypted content) and go when the card closes or App AI is turned off. See docs/plan/ai/2-summaries.md.

import { modelLabel, stripCitations, type AiEvent, type AiTask } from "@w4/ai";
import { create } from "zustand";
import { composerScope, useComposerBus } from "@/components/conversation/composer-bus";
import { ai, useAi } from "./store";

export interface CardTurn {
  role: "user" | "assistant";
  content: string;
}

/** What a sent result is marked as ("AI summary"). */
export type CardMarker = "summary" | "catch-up" | "checklist";

export interface AiCardData {
  title: string;
  /** What it covers: "3 messages", "a selection on en.wikipedia.org". */
  scope: string;
  roomId: string | null;
  threadRoot: string | null;
  /** Citation [n] → event id. */
  refs: Record<number, string>;
  /** Null while the conversation is still being read. */
  task: AiTask | null;
  marker: CardMarker;
  /** A line under the header ("12 messages couldn't be read"). */
  note: string | null;
  /** A conversation summary covers messages up to here: newer ones offer Update. */
  covered: { roomId: string; until: number } | null;
  /** Desktop: where the selection was (the card opens beside it). Null: pinned. */
  anchor: { x: number; y: number } | null;
  answer: string;
  /** Follow-up questions and their answers, after the first answer. */
  turns: CardTurn[];
  status: "running" | "done" | "error";
  error: string | null;
  progress: { done: number; of: number } | null;
  model: string;
  /** The request running now (the first answer, or a follow-up). */
  runId: string;
}

export const useAiCards = create<{ card: AiCardData | null }>(() => ({ card: null }));

let seq = 0;
const newRunId = () => `ai-${Date.now().toString(36)}-${++seq}`;
const FOLLOW_UPS = new Set<AiTask["kind"]>(["summarize-text", "summarize-conversation", "catch-up", "explain"]);

export const canFollowUp = (card: AiCardData) => Boolean(card.task && FOLLOW_UPS.has(card.task.kind));

function patch(p: Partial<AiCardData>): void {
  const card = useAiCards.getState().card;
  if (card) useAiCards.setState({ card: { ...card, ...p } });
}

/** What a card runs once its material is ready (a conversation read from the history). */
export interface Prepared {
  task: AiTask;
  refs: Record<number, string>;
  scope: string;
  note?: string | null;
  covered?: AiCardData["covered"];
}

export type CardInit = Pick<AiCardData, "title" | "scope" | "roomId" | "marker"> &
  Partial<Pick<AiCardData, "threadRoot" | "refs" | "anchor" | "note" | "covered">> &
  ({ task: AiTask; prepare?: never } | { task?: never; prepare: () => Promise<Prepared | null> });

export function openCard(init: CardInit): void {
  if (!ai) return;
  closeCard();
  const model = useAi.getState().state?.model;
  const runId = newRunId();
  const { prepare, task = null, ...rest } = init;
  useAiCards.setState({
    card: {
      threadRoot: null, refs: {}, anchor: null, note: null, covered: null, ...rest, task,
      answer: "", turns: [], status: "running", error: null, progress: null, model: model ? modelLabel(model) : "", runId,
    },
  });
  if (task) return ai.run(runId, task);
  // Still this card (not closed or replaced while the material was read)?
  const current = () => useAiCards.getState().card?.runId === runId;
  void prepare!()
    .then((ready) => {
      if (!current()) return;
      if (!ready) return patch({ status: "error", error: "There's nothing to summarize yet." });
      patch({ task: ready.task, refs: ready.refs, scope: ready.scope, note: ready.note ?? null, covered: ready.covered ?? null });
      ai?.run(runId, ready.task);
    })
    .catch(() => {
      if (current()) patch({ status: "error", error: "Couldn't read the conversation." });
    });
}

export function closeCard(): void {
  const card = useAiCards.getState().card;
  if (!card) return;
  if (card.status === "running") ai?.cancel(card.runId);
  useAiCards.setState({ card: null });
}

export function regenerate(): void {
  const card = useAiCards.getState().card;
  if (!card?.task || !ai) return;
  if (card.status === "running") ai.cancel(card.runId);
  const runId = newRunId();
  patch({ answer: "", turns: [], status: "running", error: null, progress: null, runId });
  ai.run(runId, card.task);
}

export function askFollowUp(question: string): void {
  const card = useAiCards.getState().card;
  const q = question.trim();
  if (!card?.task || !ai || !q || card.status === "running" || !canFollowUp(card)) return;
  const turns: CardTurn[] = [...card.turns, { role: "user", content: q }];
  const runId = newRunId();
  patch({ turns: [...turns, { role: "assistant", content: "" }], status: "running", error: null, runId });
  ai.run(runId, { ...card.task, followUp: { answer: card.answer, turns } } as AiTask);
}

/** Update: the summary again with only the messages since, and the last summary (the card's refs continue). */
export function updateCard(next: Prepared): void {
  const card = useAiCards.getState().card;
  if (!card || !ai || card.status === "running") return;
  const runId = newRunId();
  patch({ task: next.task, refs: { ...card.refs, ...next.refs }, scope: next.scope, covered: next.covered ?? card.covered, answer: "", turns: [], status: "running", error: null, runId });
  ai.run(runId, next.task);
}

/** The card's result into the composer (the thread's, for a thread), marked as AI; citations dropped. */
export function sendCardToChat(): void {
  const card = useAiCards.getState().card;
  if (!card?.roomId || !card.answer) return;
  const text = stripCitations(card.answer).trim();
  useComposerBus.getState().put(composerScope(card.roomId, card.threadRoot), text, { model: card.model, feature: card.marker });
  closeCard();
}

function appendDelta(card: AiCardData, text: string): Partial<AiCardData> {
  if (!card.turns.length) return { answer: card.answer + text };
  const turns = [...card.turns];
  const last = turns.at(-1)!;
  turns[turns.length - 1] = { ...last, content: last.content + text };
  return { turns };
}

function finalText(card: AiCardData, text: string): Partial<AiCardData> {
  if (!card.turns.length) return { answer: text };
  const turns = [...card.turns];
  turns[turns.length - 1] = { role: "assistant", content: text };
  return { turns };
}

function onEvent(e: AiEvent): void {
  const card = useAiCards.getState().card;
  if (!card || e.id !== card.runId) return;
  if (e.type === "delta") patch(appendDelta(card, e.text));
  else if (e.type === "text") patch(finalText(card, e.text));
  else if (e.type === "progress") patch({ progress: { done: e.done, of: e.of } });
  else if (e.type === "done") patch({ status: "done", progress: null });
  else if (e.type === "error" && e.code !== "aborted") patch({ status: "error", error: e.message, progress: null });
}

let started = false;

/** Routes the bridge's events to the card (once), and closes it when App AI goes off. */
export function startCards(): void {
  if (started || !ai) return;
  started = true;
  ai.onEvent(onEvent);
  useAi.subscribe((s) => {
    if (!s.state?.enabled) closeCard();
  });
}
