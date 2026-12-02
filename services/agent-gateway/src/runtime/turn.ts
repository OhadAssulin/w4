// The tool loop of one hosted-agent turn.
import type { RoomHandle, Logger } from "@w4/agent-sdk";
import { addUsage, emptyUsage, type ChatMessage, type ChatPart, type ChatResponse, type Effort, type LlmProvider, type Usage } from "../llm/types.js";
import type { Toolset, TurnEnv } from "./tools.js";
import { toolActivity } from "./activity-labels.js";
import { partialJsonString } from "./reply-stream.js";

export interface TurnOptions {
  provider: LlmProvider;
  model: string;
  effort: Effort;
  maxTokens: number;
  system: string[];
  prompt: string;
  toolset: Toolset;
  env: TurnEnv;
  handle: RoomHandle;
  log: Logger;
  maxIterations?: number;
  /** Stream reply text by editing the message. */
  streamReplies?: boolean;
}

export interface TurnResult {
  iterations: number;
  usage: Usage;
  stopReason: ChatResponse["stopReason"];
  replies: number;
  apps: number;
}

function assistantParts(res: ChatResponse): ChatPart[] {
  const parts: ChatPart[] = [];
  if (res.text) parts.push({ type: "text", text: res.text });
  for (const c of res.toolCalls) parts.push({ type: "tool_call", id: c.id, name: c.name, input: c.input });
  return parts;
}

async function runTools(opts: TurnOptions, res: ChatResponse): Promise<ChatPart[]> {
  const results: ChatPart[] = [];
  // In order: a reply should land before the app it introduces.
  for (const [i, call] of res.toolCalls.entries()) {
    if (call.name !== "reply") {
      const a = toolActivity(call.name, JSON.stringify(call.input ?? {}));
      opts.handle.activity(a.label, { detail: a.detail, tool: call.name });
    }
    const out = await opts.toolset.execute(call, i);
    results.push({ type: "tool_result", id: call.id, content: out.content, ...(out.isError ? { isError: true } : {}) });
    opts.log.debug("tool", { tool: call.name, error: out.isError ?? false });
  }
  return results;
}

export async function runTurn(opts: TurnOptions): Promise<TurnResult> {
  const messages: ChatMessage[] = [{ role: "user", content: opts.prompt }];
  let usage = emptyUsage();
  let stopReason: ChatResponse["stopReason"] = "other";
  let truncatedOnce = false;
  const max = opts.maxIterations ?? 6;
  let i = 0;
  for (; i < max; i++) {
    opts.env.streams.clear();
    opts.handle.activity("Thinking");
    const announced = new Set<number>();
    const res = await opts.provider.chat({
      model: opts.model,
      system: opts.system,
      messages,
      tools: opts.toolset.specs,
      serverTools: opts.toolset.serverTools,
      maxTokens: opts.maxTokens,
      effort: opts.effort,
      onToolInputDelta: (index, name, json) => {
        if (name !== "reply") return announceTool(opts, announced, index, name, json);
        if (opts.streamReplies !== false) streamDelta(opts, index, name, json);
      },
      onServerTool: (name, json) => {
        const a = toolActivity(name, json);
        opts.handle.activity(a.label, { detail: a.detail, tool: name });
      },
    });
    usage = addUsage(usage, res.usage);
    stopReason = res.stopReason;
    messages.push({ role: "assistant", content: assistantParts(res), native: res.native });
    opts.log.debug("llm step", { step: i + 1, stop: res.stopReason, tools: res.toolCalls.map((c) => c.name).join(",") || undefined, out: res.usage.outputTokens });

    if (res.stopReason === "refusal") {
      opts.log.warn("model declined", { category: res.refusal ?? undefined });
      if (!opts.env.stats.replies) await opts.handle.reply("Sorry, I can't help with that one.");
      break;
    }
    if (res.stopReason === "pause_turn") continue; // server tool loop paused: resume as-is
    if (res.stopReason === "max_tokens") {
      // A truncated tool call can't run; ask once for a shorter answer.
      if (!truncatedOnce) {
        truncatedOnce = true;
        messages.pop();
        messages.push({ role: "assistant", content: res.text ? [{ type: "text", text: res.text }] : [{ type: "text", text: "(cut off)" }] });
        messages.push({ role: "user", content: "Your last output was cut off by the length limit. Try again more compactly (prefer a template app; keep html small)." });
        continue;
      }
      if (res.text && !opts.env.stats.replies) await opts.handle.reply(res.text);
      break;
    }
    if (res.toolCalls.length && (res.stopReason === "tool_use" || res.stopReason === "end_turn")) {
      const results = await runTools(opts, res);
      messages.push({ role: "user", content: results });
      if (res.stopReason === "end_turn" || isFinalStep(res, results)) break;
      continue;
    }
    // end_turn without tools: post stray text so nothing is lost.
    if (res.text.trim() && !opts.env.stats.replies) await opts.handle.reply(res.text.trim());
    break;
  }
  return { iterations: i + 1, usage, stopReason, replies: opts.env.stats.replies, apps: opts.env.stats.apps };
}

/** Terminal tools only, including a reply, all succeeded: the answer is out, skip the extra round trip. */
const TERMINAL = new Set(["reply", "create_app", "update_app"]);
export function isFinalStep(res: ChatResponse, results: ChatPart[]): boolean {
  const names = res.toolCalls.map((c) => c.name);
  const failed = results.some((r) => r.type === "tool_result" && r.isError);
  return !failed && names.includes("reply") && names.every((n) => TERMINAL.has(n));
}

/** While the model writes a tool call (e.g. a whole app), say what it's doing; refine the detail as it arrives. */
function announceTool(opts: TurnOptions, announced: Set<number>, index: number, name: string, json: string): void {
  const a = toolActivity(name, json);
  const key = index * 2 + (a.detail ? 1 : 0);
  if (announced.has(key)) return;
  announced.add(key);
  opts.handle.activity(a.label, { detail: a.detail, tool: name });
}

function streamDelta(opts: TurnOptions, index: number, name: string, json: string): void {
  if (name !== "reply") return;
  const text = partialJsonString(json, "text");
  if (!text) return;
  let stream = opts.env.streams.get(index);
  if (!stream) {
    // The reply itself is now visible: no need for "Thinking…".
    opts.handle.activity("");
    stream = opts.handle.streamReply();
    opts.env.streams.set(index, stream);
  }
  stream.update(text);
}
