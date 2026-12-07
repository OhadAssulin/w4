// Small async helpers: serial queues per key, retries with backoff, timeouts.
import { randomBytes } from "node:crypto";

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function randomId(prefix = "", bytes = 9): string {
  return prefix + randomBytes(bytes).toString("base64url");
}

/** Runs tasks one at a time per key, in arrival order. A failing task never blocks the next. */
export class KeyedQueue {
  private tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(task);
    const tail = next.catch(() => undefined);
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    return next;
  }

  get size(): number {
    return this.tails.size;
  }
}

export interface RetryOptions {
  attempts?: number;
  baseMs?: number;
  maxMs?: number;
  /** Return false to stop retrying (non-retryable error). */
  retryable?: (err: unknown) => boolean;
  /** The wait before the next attempt when the error says (e.g. retry-after); null: the usual backoff. */
  delayFor?: (err: unknown, attempt: number) => number | null;
  onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = opts.attempts ?? 4;
  const base = opts.baseMs ?? 500;
  const max = opts.maxMs ?? 15_000;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts || (opts.retryable && !opts.retryable(err))) throw err;
      const delay = opts.delayFor?.(err, attempt) ?? Math.min(max, base * 2 ** (attempt - 1)) * (0.75 + Math.random() * 0.5);
      opts.onRetry?.(err, attempt, delay);
      await sleep(delay);
    }
  }
}

/** Matrix/HTTP errors worth retrying: rate limits, server errors, network failures. */
export function isTransientError(err: unknown): boolean {
  const e = err as { statusCode?: number; status?: number; code?: string; body?: { errcode?: string } };
  const status = e?.statusCode ?? e?.status;
  if (e?.body?.errcode === "M_LIMIT_EXCEEDED") return true;
  if (typeof status === "number") return status === 429 || status >= 500;
  return true; // network errors have no status
}

/** Bounded set of recently seen ids (dedupe redelivered events). */
export class RecentSet {
  private items = new Set<string>();
  constructor(private readonly max = 2000) {}
  has(id: string): boolean {
    return this.items.has(id);
  }
  add(id: string): boolean {
    if (this.items.has(id)) return false;
    this.items.add(id);
    if (this.items.size > this.max) {
      const first = this.items.values().next().value;
      if (first !== undefined) this.items.delete(first);
    }
    return true;
  }
}
