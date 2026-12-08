// Run a task on a connection and model: the same code in Electron main and the phone bridge. Long
// conversations go through map-reduce, long translations in parts, and follow-ups continue a card's chat.

import type { AiConnection, AiRequest, CatalogModel, Fetch } from "./types";
import { knownWindow } from "./catalog";
import { collectText } from "./client";
import { runJson } from "./structured";
import { planChunks, estimateTokens } from "./transcript";
import type { AiFollowUp, AiTask } from "./tasks";
import type { Prompt } from "./prompts/common";
import { summarizeText, summarizeConversation, notesOnPart, summarizeFromNotes, updateSummary } from "./prompts/summarize";
import { catchUp, catchUpFromNotes, catchUpFocus } from "./prompts/catch-up";
import { translate, splitText, type Translation } from "./prompts/translate";
import { explain } from "./prompts/explain";
import { rewrite, cleanRewrite } from "./prompts/rewrite";
import { draftReplies, writeReply, usableOptions, type ReplyOptions } from "./prompts/draft-reply";
import { actionItems, actionItemsFromNotes, usableActionItems, type ActionItems } from "./prompts/action-items";

export interface RunContext {
  conn: AiConnection;
  model: CatalogModel;
  fetch: Fetch;
  signal: AbortSignal;
  browser?: boolean;
  /** Streamed text of the final step (text tasks only). */
  onDelta?: (text: string) => void;
  /** Map-reduce: parts read so far. */
  onProgress?: (done: number, of: number) => void;
}

export type TaskResult = { type: "text"; text: string } | { type: "json"; value: unknown };

/** How many map steps run at once. */
const PARALLEL = 4;
/** GPT models think before they answer, out of the same output budget. */
const REASONING_HEADROOM = 4096;

function windowOf(model: CatalogModel): number {
  return model.window ?? knownWindow(model.vendor, model.version);
}

function toRequest(prompt: Prompt, model: CatalogModel): Omit<AiRequest, "json"> {
  const headroom = model.vendor === "gpt" ? REASONING_HEADROOM : 0;
  return { model: model.id, vendor: model.vendor, system: prompt.system, messages: prompt.messages, maxTokens: prompt.maxTokens + headroom };
}

async function runPrompt(prompt: Prompt, ctx: RunContext, stream: boolean): Promise<TaskResult> {
  const req = toRequest(prompt, ctx.model);
  const opts = { fetch: ctx.fetch, signal: ctx.signal, browser: ctx.browser };
  if (prompt.output === "text") return { type: "text", text: await collectText(ctx.conn, req, opts, stream ? ctx.onDelta : undefined) };
  return { type: "json", value: await runJson(ctx.conn, req, prompt.output.name, prompt.output.schema, opts) };
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i]!, i);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

type TranscriptTask = Extract<AiTask, { kind: "summarize-conversation" | "catch-up" | "action-items" }>;

/** The one-pass prompt for a transcript task. */
function singlePass(task: TranscriptTask, transcript: string): Prompt {
  if (task.kind === "catch-up") return catchUp({ ...task, transcript });
  if (task.kind === "action-items") return actionItems({ ...task, transcript });
  if (task.previous) return updateSummary({ ...task, previous: task.previous, transcript });
  return summarizeConversation({ ...task, transcript });
}

function fromNotes(task: TranscriptTask, notes: string[]): Prompt {
  if (task.kind === "catch-up") return catchUpFromNotes({ ...task, notes });
  if (task.kind === "action-items") return actionItemsFromNotes({ ...task, notes });
  if (task.previous) return updateSummary({ ...task, previous: task.previous, transcript: notes.join("\n\n") });
  return summarizeFromNotes({ ...task, notes });
}

/** One pass when the transcript fits, otherwise notes on each part (in parallel), then the task on the notes. */
async function runTranscript(task: TranscriptTask, ctx: RunContext): Promise<TaskResult> {
  const { chunks } = planChunks(task.lines, windowOf(ctx.model));
  if (chunks.length <= 1) return runPrompt(singlePass(task, task.lines.join("\n")), ctx, true);
  const focus = task.kind === "catch-up" ? catchUpFocus(task.me) : null;
  let done = 0;
  ctx.onProgress?.(0, chunks.length);
  const notes = await mapLimit(chunks, PARALLEL, async (lines, i) => {
    const prompt = notesOnPart({ room: task.room, part: i + 1, of: chunks.length, transcript: lines.join("\n"), focus });
    const result = await runPrompt(prompt, ctx, false);
    ctx.onProgress?.(++done, chunks.length);
    return result.type === "text" ? result.text : "";
  });
  return runPrompt(fromNotes(task, notes), ctx, true);
}

async function runTranslate(task: Extract<AiTask, { kind: "translate" }>, ctx: RunContext): Promise<TaskResult> {
  const parts = splitText(task.text);
  const results: Translation[] = [];
  for (const [i, text] of parts.entries()) {
    const result = await runPrompt(translate({ ...task, text }), ctx, false);
    if (result.type === "json") results.push(result.value as Translation);
    if (parts.length > 1) ctx.onProgress?.(i + 1, parts.length);
  }
  const value: Translation = { from: results[0]?.from ?? "", text: results.map((r) => r.text).join("") };
  return { type: "json", value };
}

/** The lines that fit in `share` of the window, keeping the latest. */
function fitLines(lines: readonly string[], window: number, share = 0.5): string[] {
  const budget = window * share;
  const out: string[] = [];
  let tokens = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    tokens += estimateTokens([lines[i]!]);
    if (tokens > budget) break;
    out.unshift(lines[i]!);
  }
  return out;
}

/** The prompt a card's first answer came from (a transcript that doesn't fit keeps its latest lines). */
function basePrompt(task: AiTask, window: number): Prompt {
  switch (task.kind) {
    case "summarize-text": return summarizeText(task);
    case "summarize-conversation":
    case "catch-up":
    case "action-items": return singlePass(task, fitLines(task.lines, window).join("\n"));
    case "translate": return translate(task);
    case "explain": return explainPrompt(task);
    case "rewrite": return rewrite(task);
    case "draft-reply": return replyPrompt(task);
  }
}

function explainPrompt(task: Extract<AiTask, { kind: "explain" }>): Prompt {
  const c = task.context;
  const context = c.kind === "messages" ? { ...c, transcript: c.lines.join("\n") } : c;
  return explain({ text: task.text, language: task.language, context });
}

function replyPrompt(task: Extract<AiTask, { kind: "draft-reply" }>): Prompt {
  const input = { ...task, transcript: task.lines.join("\n") };
  return task.instruction ? writeReply({ ...input, instruction: task.instruction }) : draftReplies(input);
}

/** A follow-up question in the AI card: the first prompt, its answer, then the chat so far. Always text. */
async function runFollowUp(task: AiTask, followUp: AiFollowUp, ctx: RunContext): Promise<TaskResult> {
  const base = basePrompt(task, windowOf(ctx.model));
  const prompt: Prompt = {
    system: `${base.system}\n\nAfter your first answer, the person asks follow-up questions about the same material. Answer them briefly, in the language they ask in, citing references when there are any.`,
    messages: [...base.messages, { role: "assistant", content: followUp.answer }, ...followUp.turns],
    maxTokens: 1500,
    output: "text",
  };
  return runPrompt(prompt, ctx, true);
}

/** Run a task to its result. Text tasks stream through `onDelta`; structured ones return the validated JSON. */
export async function runTask(task: AiTask, ctx: RunContext): Promise<TaskResult> {
  if ("followUp" in task && task.followUp) return runFollowUp(task, task.followUp, ctx);
  switch (task.kind) {
    case "summarize-conversation":
    case "catch-up":
      return runTranscript(task, ctx);
    case "action-items": {
      const result = await runTranscript(task, ctx);
      return { type: "json", value: usableActionItems(result.type === "json" ? (result.value as ActionItems) : { items: [], events: [] }) };
    }
    case "translate":
      return runTranslate(task, ctx);
    case "rewrite": {
      const result = await runPrompt(rewrite(task), ctx, true);
      return { type: "text", text: result.type === "text" ? cleanRewrite(result.text) : "" };
    }
    case "draft-reply": {
      const result = await runPrompt(replyPrompt(task), ctx, true);
      if (result.type === "text") return result;
      return { type: "json", value: { options: usableOptions(result.value as ReplyOptions) } };
    }
    default:
      return runPrompt(basePrompt(task, windowOf(ctx.model)), ctx, true);
  }
}
