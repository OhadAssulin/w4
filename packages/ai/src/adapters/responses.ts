// OpenAI's `/v1/responses`, streamed: an OpenAI API key (the newer GPT families are responses-first).

import { AiError, type AiConnection, type AiRequest } from "../types";
import { sseEvents } from "../stream";
import { apiUrl, hostOf, openStream, parseData, streamError, type StreamOptions } from "./http";

export function responsesBody(req: AiRequest): Record<string, unknown> {
  return {
    model: req.model,
    stream: true,
    store: false,
    instructions: req.system,
    max_output_tokens: req.maxTokens,
    input: req.messages.map((m) => ({ role: m.role, content: m.content })),
    ...(req.json && { text: { format: { type: "json_schema", name: req.json.name, schema: req.json.schema, strict: true } } }),
  };
}

interface ResponseEvent {
  type?: string;
  delta?: unknown;
  message?: unknown;
  response?: { error?: { message?: unknown } | null; incomplete_details?: { reason?: unknown } | null };
}

export async function* responses(conn: AiConnection, req: AiRequest, opts: StreamOptions): AsyncGenerator<string> {
  const url = apiUrl(conn.baseUrl, "/responses");
  const body = await openStream(url, { authorization: `Bearer ${conn.key}` }, responsesBody(req), opts);
  let refusal = "";
  for await (const { data } of sseEvents(body, opts.signal)) {
    const e = parseData(data) as ResponseEvent | null;
    if (!e?.type) continue;
    if (e.type === "response.output_text.delta" && typeof e.delta === "string") yield e.delta;
    else if (e.type === "response.refusal.delta" && typeof e.delta === "string") refusal += e.delta;
    else if (e.type === "error") throw streamError({ error: { message: e.message } }, url);
    else if (e.type === "response.failed") throw streamError(e.response ?? {}, url);
    else if (e.type === "response.completed" || e.type === "response.incomplete") break;
  }
  if (refusal) throw new AiError("bad-output", `${hostOf(url)} declined: ${refusal.slice(0, 200)}`);
}
