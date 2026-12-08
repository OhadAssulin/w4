// OpenAI-compatible `/v1/chat/completions`, streamed: this device's LiteLLM proxy (GPT and Claude alike).

import type { AiConnection, AiRequest, ChatMessage } from "../types";
import { sseEvents } from "../stream";
import { apiUrl, openStream, parseData, streamError, type StreamOptions } from "./http";

/** A cached prefix goes as a content part with `cache_control`, which LiteLLM passes to Claude (GPT caches by itself). */
function messageBody(m: ChatMessage, vendor: AiRequest["vendor"]): unknown {
  if (m.cache && vendor === "claude") {
    return { role: m.role, content: [{ type: "text", text: m.content, cache_control: { type: "ephemeral" } }] };
  }
  return { role: m.role, content: m.content };
}

export function chatCompletionsBody(req: AiRequest): Record<string, unknown> {
  return {
    model: req.model,
    stream: true,
    max_tokens: req.maxTokens,
    messages: [{ role: "system", content: req.system }, ...req.messages.map((m) => messageBody(m, req.vendor))],
    ...(req.json && {
      response_format: { type: "json_schema", json_schema: { name: req.json.name, schema: req.json.schema, strict: true } },
    }),
  };
}

interface Chunk {
  error?: unknown;
  choices?: { delta?: { content?: unknown; tool_calls?: { function?: { arguments?: unknown } }[] } }[];
}

/** The reply's text as it streams. Structured replies stream as JSON text (as content, or as a tool call's arguments). */
export async function* chatCompletions(conn: AiConnection, req: AiRequest, opts: StreamOptions): AsyncGenerator<string> {
  const url = apiUrl(conn.baseUrl, "/chat/completions");
  const body = await openStream(url, { authorization: `Bearer ${conn.key}` }, chatCompletionsBody(req), opts);
  for await (const { data } of sseEvents(body, opts.signal)) {
    if (data === "[DONE]") return;
    const chunk = parseData(data) as Chunk | null;
    if (!chunk) continue;
    if (chunk.error) throw streamError(chunk, url);
    const delta = chunk.choices?.[0]?.delta;
    if (typeof delta?.content === "string" && delta.content) yield delta.content;
    const args = delta?.tool_calls?.[0]?.function?.arguments;
    if (typeof args === "string" && args) yield args;
  }
}
