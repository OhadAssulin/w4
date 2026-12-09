// What one turn cost: tokens, money and time. Every runtime reports turns the
// same way, so a benchmark can compare an ability's directed turn with the same
// request asked plainly. Kept in <storageDir>/turns.jsonl, one JSON object a line.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Logger } from "./log.js";

export interface TurnUsage {
  /** What started it: "message", "app_call", "convert", "approval"… */
  trigger: string;
  /** The ability it ran ("shortlist"), if any. */
  ability?: string;
  /** How it ran: a handler (no model), a turn built for the ability, or the usual turn. */
  mode: "handler" | "directed" | "general";
  roomId?: string;
  /** The message that started it. */
  eventId?: string;
  model?: string;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Model requests made during the turn. */
  modelCalls: number;
  /** From the start of the turn to the first text people saw (null: none was streamed). */
  firstWordMs: number | null;
  doneMs: number;
  /** When it finished (ms). */
  ts: number;
}

/** Everything the model read: fresh input plus what came from the cache or went into it. */
export const totalInputTokens = (u: Pick<TurnUsage, "inputTokens" | "cacheReadTokens" | "cacheWriteTokens">) => u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens;

export function writeTurn(file: string, usage: TurnUsage, log: Logger): void {
  log.info("turn usage", { ...usage, totalInputTokens: totalInputTokens(usage) });
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify(usage)}\n`, { mode: 0o600 });
  } catch (err) {
    log.warn("couldn't record the turn", { error: String((err as Error)?.message ?? err) });
  }
}
