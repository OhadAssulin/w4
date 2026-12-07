// Retry LLM calls on rate limits, overload and server/network errors.
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { withRetry } from "@w4/agent-sdk";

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

export function withLlmRetry<T>(
  fn: () => Promise<T>,
  opts: { attempts?: number; onRetry?: (err: unknown, attempt: number, delayMs: number) => void } = {},
): Promise<T> {
  // retry-after when the provider sends one, else 1s, 2s, 4s… (capped at 20s) with jitter.
  return withRetry(fn, { attempts: opts.attempts ?? 4, baseMs: 1000, maxMs: 20_000, retryable: isRetryableLlmError, delayFor: retryAfterMs, onRetry: opts.onRetry });
}
