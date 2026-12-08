// One entry point for a streamed request on any connection: picks the adapter, retries once on 429/5xx
// before anything has streamed, and gives up when the stream goes quiet.

import { AiError, type AiConnection, type AiRequest } from "./types";
import type { StreamOptions } from "./adapters/http";
import { chatCompletions } from "./adapters/chat-completions";
import { responses } from "./adapters/responses";
import { messages } from "./adapters/messages";

export type { StreamOptions } from "./adapters/http";

/** No bytes for this long (including the wait for the first one) ends the request. */
export const IDLE_TIMEOUT_MS = 120_000;
const RETRY_WAIT_MS = 1_500;

function adapterFor(conn: AiConnection) {
  if (conn.kind === "openai") return responses;
  if (conn.kind === "anthropic") return messages;
  return chatCompletions;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new AiError("aborted", "Cancelled"));
    }, { once: true });
  });
}

/** A signal that aborts with the caller's, or after `ms` without a `touch()`. */
function idleSignal(outer: AbortSignal, ms: number): { signal: AbortSignal; touch: () => void; timedOut: () => boolean; stop: () => void } {
  const ctrl = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const touch = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, ms);
  };
  const onAbort = () => ctrl.abort();
  if (outer.aborted) ctrl.abort();
  else outer.addEventListener("abort", onAbort, { once: true });
  touch();
  return {
    signal: ctrl.signal,
    touch,
    timedOut: () => timedOut,
    stop: () => {
      clearTimeout(timer);
      outer.removeEventListener("abort", onAbort);
    },
  };
}

function asAiError(e: unknown, outer: AbortSignal, timedOut: boolean): AiError {
  if (timedOut) return new AiError("network", "The model stopped answering");
  if (outer.aborted) return new AiError("aborted", "Cancelled");
  if (e instanceof AiError) return e;
  return new AiError("network", "The connection to the model dropped");
}

const retryable = (e: AiError) => e.code === "rate" || e.code === "server";

/** The reply's text deltas. Throws AiError (code "aborted" when the caller's signal fired). */
export async function* streamText(conn: AiConnection, req: AiRequest, opts: StreamOptions, idleMs = IDLE_TIMEOUT_MS): AsyncGenerator<string> {
  const adapter = adapterFor(conn);
  for (let attempt = 0; ; attempt++) {
    const idle = idleSignal(opts.signal, idleMs);
    let streamed = false;
    try {
      for await (const delta of adapter(conn, req, { ...opts, signal: idle.signal })) {
        idle.touch();
        streamed = true;
        yield delta;
      }
      return;
    } catch (e) {
      const err = asAiError(e, opts.signal, idle.timedOut());
      if (streamed || attempt > 0 || !retryable(err)) throw err;
      await wait(err.retryAfterMs ?? RETRY_WAIT_MS, opts.signal);
    } finally {
      idle.stop();
    }
  }
}

/** The whole reply as one string, reporting deltas as they come. */
export async function collectText(conn: AiConnection, req: AiRequest, opts: StreamOptions, onDelta?: (text: string) => void): Promise<string> {
  let text = "";
  for await (const delta of streamText(conn, req, opts)) {
    text += delta;
    onDelta?.(delta);
  }
  return text;
}
