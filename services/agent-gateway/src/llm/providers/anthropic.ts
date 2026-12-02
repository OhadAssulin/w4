// Anthropic provider (official SDK). Credentials come from the environment
// (ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL).
//
// Claude Opus 5.5 rules respected here: no `thinking: disabled` and no
// budget_tokens (thinking is adaptive by default, depth via
// output_config.effort), tool_choice stays "auto", no assistant prefill,
// stop_reason is always checked by the caller, the stable system prompt is
// cached, and requests stream (finalMessage) so big app HTML can't time out.
import Anthropic from "@anthropic-ai/sdk";
import type { MessageStream } from "@anthropic-ai/sdk/lib/MessageStream";
import type { ChatMessage, ChatRequest, ChatResponse, LlmProvider, StopReason } from "../types.js";
import { withLlmRetry } from "../retry.js";

export interface AnthropicProviderOptions {
  /** Server-side refusal fallbacks (beta). Off unless W4_ANTHROPIC_FALLBACKS=on. */
  fallbacks?: boolean;
  client?: Anthropic;
  onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
}

/** Models that reject output_config.effort. */
const NO_EFFORT = /claude-3|haiku-4|sonnet-4-5|opus-4-[01]|opus-4-5/;

function toAnthropicMessages(messages: ChatMessage[]): Anthropic.MessageParam[] {
  return messages.map((m, index): Anthropic.MessageParam => {
    if (m.role === "user") {
      if (typeof m.content === "string") {
        // The turn context is the first user message; cache it so the tool
        // loop's follow-up requests in the same turn reuse it.
        if (index === 0) return { role: "user", content: [{ type: "text", text: m.content, cache_control: { type: "ephemeral" } }] };
        return { role: "user", content: m.content };
      }
      const blocks = m.content.map((p): Anthropic.ContentBlockParam => {
        if (p.type === "tool_result") return { type: "tool_result", tool_use_id: p.id, content: p.content, ...(p.isError ? { is_error: true } : {}) };
        if (p.type === "text") return { type: "text", text: p.text };
        throw new Error("tool_call parts belong in assistant messages");
      });
      return { role: "user", content: blocks };
    }
    if (m.native?.provider === "anthropic") {
      // Replay the model's own blocks unchanged (thinking, server tool results).
      return { role: "assistant", content: m.native.content as Anthropic.ContentBlockParam[] };
    }
    const blocks = m.content.map((p): Anthropic.ContentBlockParam => {
      if (p.type === "text") return { type: "text", text: p.text };
      if (p.type === "tool_call") return { type: "tool_use", id: p.id, name: p.name, input: p.input };
      throw new Error("tool_result parts belong in user messages");
    });
    return { role: "assistant", content: blocks };
  });
}

function mapStop(reason: string | null): StopReason {
  switch (reason) {
    case "end_turn":
    case "tool_use":
    case "max_tokens":
    case "refusal":
    case "pause_turn":
      return reason;
    case "stop_sequence":
      return "end_turn";
    default:
      return "other";
  }
}

export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  private client: Anthropic;

  constructor(private readonly opts: AnthropicProviderOptions = {}) {
    // Retries are ours (typed errors + backoff), so the SDK's are off.
    this.client = opts.client ?? new Anthropic({ maxRetries: 0, timeout: 10 * 60_000 });
  }

  buildParams(req: ChatRequest): Anthropic.MessageStreamParams {
    const system: Anthropic.TextBlockParam[] = req.system
      .filter((s) => s.trim())
      .map((text, i, all) => ({ type: "text", text, ...(i === all.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}) }));
    const tools: Anthropic.ToolUnion[] = [
      ...(req.tools ?? []).map(
        (t): Anthropic.Tool => ({
          name: t.name,
          description: t.description,
          input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
          ...(t.streamInput ? { eager_input_streaming: true } : {}),
        }),
      ),
      ...(req.serverTools ?? []).filter((s) => s.provider === "anthropic").map((s) => s.definition as unknown as Anthropic.ToolUnion),
    ];
    return {
      model: req.model,
      max_tokens: req.maxTokens,
      system,
      messages: toAnthropicMessages(req.messages),
      ...(tools.length ? { tools, tool_choice: { type: "auto" } } : {}),
      ...(req.effort && !NO_EFFORT.test(req.model) ? { output_config: { effort: req.effort } } : {}),
    };
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const params = this.buildParams(req);
    const message = await withLlmRetry(() => this.once(params, req), { onRetry: this.opts.onRetry });
    let text = "";
    const toolCalls: ChatResponse["toolCalls"] = [];
    for (const block of message.content) {
      if (block.type === "text") text += block.text;
      else if (block.type === "tool_use") {
        const input = typeof block.input === "object" && block.input !== null ? (block.input as Record<string, unknown>) : {};
        toolCalls.push({ id: block.id, name: block.name, input });
      }
    }
    const u = message.usage;
    return {
      text,
      toolCalls,
      stopReason: mapStop(message.stop_reason),
      usage: {
        inputTokens: u.input_tokens,
        outputTokens: u.output_tokens,
        cacheReadTokens: u.cache_read_input_tokens ?? 0,
        cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
      },
      model: message.model,
      native: { provider: "anthropic", content: message.content },
      refusal: message.stop_reason === "refusal" ? (message.stop_details?.category ?? null) : undefined,
    };
  }

  private async once(body: Anthropic.MessageStreamParams, req: ChatRequest): Promise<Anthropic.Message> {
    const stream: MessageStream = this.opts.fallbacks
      ? (this.client.beta.messages.stream(
          { ...body, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming,
          { signal: req.signal },
        ) as unknown as MessageStream)
      : this.client.messages.stream(body, { signal: req.signal });
    if (req.onToolInputDelta || req.onServerTool) {
      const tools = new Map<number, { name: string; json: string; order: number; server: boolean }>();
      let order = 0;
      const notify = (t: { name: string; json: string; order: number; server: boolean }) => {
        try {
          if (t.server) req.onServerTool?.(t.name, t.json);
          else req.onToolInputDelta?.(t.order, t.name, t.json);
        } catch {
          // streaming UI must never break the request
        }
      };
      stream.on("streamEvent", (ev) => {
        if (ev.type === "content_block_start" && (ev.content_block.type === "tool_use" || ev.content_block.type === "server_tool_use")) {
          const t = { name: ev.content_block.name, json: "", order: order++, server: ev.content_block.type === "server_tool_use" };
          tools.set(ev.index, t);
          if (t.server) notify(t);
        } else if (ev.type === "content_block_delta" && ev.delta.type === "input_json_delta") {
          const t = tools.get(ev.index);
          if (!t) return;
          t.json += ev.delta.partial_json;
          notify(t);
        }
      });
    }
    return stream.finalMessage();
  }
}
