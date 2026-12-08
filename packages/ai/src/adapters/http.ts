// What the three adapters share: URLs, the POST that opens a stream, and turning failures into AiErrors
// whose messages carry the host and status, never the prompt.

import { AiError, type AiErrorCode, type Fetch } from "../types";

export interface StreamOptions {
  fetch: Fetch;
  signal: AbortSignal;
  /** A web view (phones): Anthropic needs a header to accept browser requests. */
  browser?: boolean;
}

/** base + path, adding /v1 unless the base already ends with it: ("https://proxy/", "/chat/completions"). */
export function apiUrl(base: string, path: string): string {
  const b = base.replace(/\/+$/, "");
  return b.endsWith("/v1") ? `${b}${path}` : `${b}/v1${path}`;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "the model's server";
  }
}

function codeFor(status: number): AiErrorCode {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate";
  if (status === 529 || status >= 500) return "server";
  return "request";
}

/** A short, prompt-free detail from an error body: `{ error: { message } }` (both vendors) or `{ message }`. */
function detailOf(json: unknown): string {
  const j = json as { error?: { message?: unknown } | string; message?: unknown } | null;
  const raw = typeof j?.error === "string" ? j.error : (j?.error?.message ?? j?.message);
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").slice(0, 200) : "";
}

function retryAfterMs(res: Response): number | undefined {
  const value = res.headers.get("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? Math.min(seconds * 1000, 30_000) : undefined;
}

/** POST a JSON body and return the streaming response, or throw an AiError. */
export async function openStream(url: string, headers: Record<string, string>, body: unknown, opts: StreamOptions): Promise<ReadableStream<Uint8Array>> {
  let res: Response;
  try {
    res = await opts.fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream", ...headers },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch {
    if (opts.signal.aborted) throw new AiError("aborted", "Cancelled");
    throw new AiError("network", `Couldn't reach ${hostOf(url)}`);
  }
  if (!res.ok) {
    const detail = detailOf(await res.json().catch(() => null));
    const message = `${hostOf(url)} answered ${res.status}${detail ? `: ${detail}` : ""}`;
    throw new AiError(codeFor(res.status), message, res.status, retryAfterMs(res));
  }
  if (!res.body) throw new AiError("server", `${hostOf(url)} sent an empty reply`);
  return res.body;
}

/** An error the stream itself reported (a data line with `error`). */
export function streamError(json: unknown, url: string): AiError {
  const detail = detailOf(json);
  const type = String((json as { error?: { type?: unknown; code?: unknown } })?.error?.type ?? "");
  const code: AiErrorCode = /rate|overloaded/i.test(type) ? "rate"
    : /auth|permission/i.test(type) ? "auth"
    : /invalid|request|not_found|context/i.test(type) ? "request"
    : "server";
  return new AiError(code, `${hostOf(url)} stopped${detail ? `: ${detail}` : ""}`);
}

/** Parse one event's data, or null when it isn't JSON (a keep-alive or "[DONE]"). */
export function parseData(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}
