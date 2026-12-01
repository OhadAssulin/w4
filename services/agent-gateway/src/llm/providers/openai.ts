// OpenAI-compatible provider (OpenAI, Azure OpenAI, vLLM, Ollama, LiteLLM …).
// Configure with OPENAI_API_KEY and optionally OPENAI_BASE_URL.
import OpenAI from "openai";
import type { ChatMessage, ChatRequest, ChatResponse, LlmProvider, StopReason } from "../types.js";
import { withLlmRetry } from "../retry.js";

type OAMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

function toOpenAiMessages(system: string[], messages: ChatMessage[]): OAMessage[] {
  const out: OAMessage[] = [{ role: "system", content: system.join("\n\n") }];
  for (const m of messages) {
    if (m.role === "user") {
      if (typeof m.content === "string") {
        out.push({ role: "user", content: m.content });
        continue;
      }
      for (const p of m.content) {
        if (p.type === "tool_result") out.push({ role: "tool", tool_call_id: p.id, content: p.isError ? `ERROR: ${p.content}` : p.content });
        else if (p.type === "text") out.push({ role: "user", content: p.text });
      }
      continue;
    }
    const text = m.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
    const calls = m.content.flatMap((p) =>
      p.type === "tool_call" ? [{ id: p.id, type: "function" as const, function: { name: p.name, arguments: JSON.stringify(p.input) } }] : [],
    );
    out.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
  }
  return out;
}

function mapStop(reason: string | null | undefined): StopReason {
  if (reason === "tool_calls" || reason === "function_call") return "tool_use";
  if (reason === "length") return "max_tokens";
  if (reason === "content_filter") return "refusal";
  if (reason === "stop") return "end_turn";
  return "other";
}

export class OpenAiProvider implements LlmProvider {
  readonly name = "openai";
  private client: OpenAI;

  constructor(client?: OpenAI) {
    this.client = client ?? new OpenAI({ maxRetries: 0 });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const tools = (req.tools ?? []).map((t) => ({
      type: "function" as const,
      function: { name: t.name, description: t.description, parameters: t.inputSchema },
    }));
    const res = await withLlmRetry(() =>
      this.client.chat.completions.create(
        {
          model: req.model,
          max_completion_tokens: req.maxTokens,
          messages: toOpenAiMessages(req.system, req.messages),
          ...(tools.length ? { tools, tool_choice: "auto" as const } : {}),
        },
        { signal: req.signal },
      ),
    );
    const choice = res.choices[0];
    const msg = choice?.message;
    const toolCalls = (msg?.tool_calls ?? []).flatMap((c) => {
      if (c.type !== "function") return [];
      let input: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse(c.function.arguments || "{}");
        if (parsed && typeof parsed === "object") input = parsed as Record<string, unknown>;
      } catch {
        input = {};
      }
      return [{ id: c.id, name: c.function.name, input }];
    });
    return {
      text: msg?.content ?? "",
      toolCalls,
      stopReason: mapStop(choice?.finish_reason),
      usage: {
        inputTokens: res.usage?.prompt_tokens ?? 0,
        outputTokens: res.usage?.completion_tokens ?? 0,
        cacheReadTokens: res.usage?.prompt_tokens_details?.cached_tokens ?? 0,
        cacheWriteTokens: 0,
      },
      model: res.model,
    };
  }
}
