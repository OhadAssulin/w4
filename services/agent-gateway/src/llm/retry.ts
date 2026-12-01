// Retry LLM calls on rate limits, overload and server/network errors.
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function isRetryableLlmError(err: unknown): boolean {
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) return true;
  if (err instanceof Anthropic.APIConnectionError) return true; // includes timeouts
  if (err instanceof Anthropic.APIError) return err.status === 408 || err.status === 409 || err.status === 429 || (err.status ?? 0) >= 500;
  if (err instanceof OpenAI.RateLimitError || err instanceof OpenAI.InternalServerError || err instanceof OpenAI.APIConnectionError) return true;
  if (err instanceof OpenAI.APIError) return err.status === 429 || (err.status ?? 0) >= 500;
  return false;
}

function retryAfterMs(err: unknown): number | null {
  const headers = (err as { headers?: Headers | Record<string, string> })?.headers;
  const raw = headers instanceof Headers ? headers.get("retry-after") : headers?.["retry-after"];
  const secs = raw ? Number(raw) : NaN;
  return Number.isFinite(secs) ? Math.min(60_000, secs * 1000) : null;
}

export async function withLlmRetry<T>(
  fn: () => Promise<T>,
  opts: { attempts?: number; onRetry?: (err: unknown, attempt: number, delayMs: number) => void } = {},
): Promise<T> {
  const attempts = opts.attempts ?? 4;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts || !isRetryableLlmError(err)) throw err;
      const delay = retryAfterMs(err) ?? Math.min(20_000, 1000 * 2 ** (attempt - 1)) * (0.75 + Math.random() * 0.5);
      opts.onRetry?.(err, attempt, delay);
      await sleep(delay);
    }
  }
}
