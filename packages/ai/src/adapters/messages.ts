// Anthropic's `/v1/messages`, streamed: an Anthropic API key. Structured output is a forced tool whose
// input streams as JSON text.

import type { AiConnection, AiRequest, ChatMessage } from "../types";
import { sseEvents } from "../stream";
import { apiUrl, openStream, parseData, streamError, type StreamOptions } from "./http";

export const ANTHROPIC_VERSION = "2023-06-01";

function content(m: ChatMessage): unknown {
  return [{ type: "text", text: m.content, ...(m.cache && { cache_control: { type: "ephemeral" } }) }];
}

export function messagesBody(req: AiRequest): Record<string, unknown> {
  return {
    model: req.model,
    stream: true,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: req.messages.map((m) => ({ role: m.role, content: content(m) })),
    ...(req.json && {
      tools: [{ name: req.json.name, description: "Return the result in this shape.", input_schema: req.json.schema }],
      tool_choice: { type: "tool", name: req.json.name },
    }),
  };
}

interface MessageEvent {
  type?: string;
  delta?: { type?: string; text?: unknown; partial_json?: unknown };
  error?: unknown;
}

export async function* messages(conn: AiConnection, req: AiRequest, opts: StreamOptions): AsyncGenerator<string> {
  const url = apiUrl(conn.baseUrl, "/messages");
  const headers: Record<string, string> = { "x-api-key": conn.key, "anthropic-version": ANTHROPIC_VERSION };
  if (opts.browser) headers["anthropic-dangerous-direct-browser-access"] = "true";
  const body = await openStream(url, headers, messagesBody(req), opts);
  for await (const { data } of sseEvents(body, opts.signal)) {
    const e = parseData(data) as MessageEvent | null;
    if (!e?.type) continue;
    if (e.type === "error") throw streamError(e, url);
    if (e.type === "message_stop") return;
    if (e.type !== "content_block_delta" || !e.delta) continue;
    if (e.delta.type === "text_delta" && typeof e.delta.text === "string") yield e.delta.text;
    if (e.delta.type === "input_json_delta" && typeof e.delta.partial_json === "string") yield e.delta.partial_json;
  }
}
