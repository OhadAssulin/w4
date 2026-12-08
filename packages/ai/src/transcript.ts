// Timeline messages → a compact transcript whose lines carry refs ([12] → an event id), so results can cite
// the messages they came from. Also the token estimate, the chunk plan for long conversations, and reading
// citations back out of a result.

export interface TranscriptMessage {
  /** The event id a ref points back to. */
  id: string;
  sender: string;
  /** Milliseconds since the epoch. */
  ts: number;
  /** The body (latest edit), with attachments and apps already written as "[photo]", "[app: Trip poll]". */
  text: string;
  /** The thread's name, when the message is in one. */
  thread?: string | null;
  /** The name of whoever the message replies to. */
  replyTo?: string | null;
  /** Catch me up marks messages before the read marker "read" and the rest "new". */
  section?: "read" | "new";
  /** It mentions the person the transcript is for (Catch me up's "For you"). */
  mentionsMe?: boolean;
}

export interface Transcript {
  lines: string[];
  /** refs[n] is the event id of line [n]. */
  refs: Record<number, string>;
}

const SECTION_TITLES = { read: "— Already read (for context) —", new: "— New since you last read —" } as const;

/** "Tue 2026-12-02 14:05" in the given time zone: every line says when, so "Friday" can be resolved. */
export function lineTime(ts: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ts));
  const p = (type: Intl.DateTimeFormatPartTypes) => parts.find((x) => x.type === type)?.value ?? "";
  return `${p("weekday")} ${p("year")}-${p("month")}-${p("day")} ${p("hour")}:${p("minute")}`;
}

function context(m: TranscriptMessage): string {
  const bits = [m.thread && `in thread "${m.thread}"`, m.replyTo && `replying to ${m.replyTo}`, m.mentionsMe && "mentions you"].filter(Boolean);
  return bits.length ? ` (${bits.join(", ")})` : "";
}

/** Messages, oldest first → transcript lines. Line breaks inside a message are indented under it. */
export function buildTranscript(messages: readonly TranscriptMessage[], opts: { timeZone: string; firstRef?: number }): Transcript {
  const lines: string[] = [];
  const refs: Record<number, string> = {};
  let ref = opts.firstRef ?? 1;
  let section: TranscriptMessage["section"];
  for (const m of messages) {
    if (m.section && m.section !== section) lines.push(SECTION_TITLES[m.section]);
    section = m.section;
    const body = m.text.trim().replace(/\r?\n/g, "\n    ");
    lines.push(`[${ref}] ${lineTime(m.ts, opts.timeZone)} ${m.sender}${context(m)}: ${body}`);
    refs[ref] = m.id;
    ref++;
  }
  return { lines, refs };
}

/** Tokens, roughly: characters / 4. */
export function estimateTokens(text: string | readonly string[]): number {
  const chars = typeof text === "string" ? text.length : text.reduce((n, l) => n + l.length + 1, 0);
  return Math.ceil(chars / 4);
}

export interface ChunkPlan {
  /** One chunk: a single pass. More: map-reduce. */
  chunks: string[][];
}

/**
 * Fit a transcript to a model: one pass when it fits in `share` of the window, otherwise chunks of about
 * `chunkTokens` each (a line longer than a chunk is cut to fit).
 */
export function planChunks(lines: readonly string[], window: number, opts: { share?: number; chunkTokens?: number } = {}): ChunkPlan {
  const budget = Math.floor(window * (opts.share ?? 0.6));
  if (estimateTokens(lines) <= budget) return { chunks: [[...lines]] };
  const chunkTokens = Math.min(opts.chunkTokens ?? 30_000, budget);
  const maxLine = chunkTokens * 4;
  const chunks: string[][] = [];
  let current: string[] = [];
  let tokens = 0;
  for (const raw of lines) {
    const line = raw.length > maxLine ? `${raw.slice(0, maxLine - 1)}…` : raw;
    const t = estimateTokens([line]);
    if (current.length && tokens + t > chunkTokens) {
      chunks.push(current);
      current = [];
      tokens = 0;
    }
    current.push(line);
    tokens += t;
  }
  if (current.length) chunks.push(current);
  return { chunks };
}

export type CitedSegment = { type: "text"; text: string } | { type: "ref"; ref: number };

const CITATION = /\[(\d+(?:\s*(?:,|–|-)\s*\d+)*)\]/g;
const MAX_RANGE = 12;

function refsIn(group: string): number[] {
  const out: number[] = [];
  for (const part of group.split(",")) {
    const range = /^\s*(\d+)\s*[–-]\s*(\d+)\s*$/.exec(part);
    if (range) {
      const from = Number(range[1]);
      const to = Math.min(Number(range[2]), from + MAX_RANGE - 1);
      for (let n = from; n <= to; n++) out.push(n);
    } else out.push(Number(part.trim()));
  }
  return out;
}

/**
 * A result → text and citation segments: "[4]", "[4, 9]" and "[4–6]" become refs. Refs that don't exist are
 * dropped (with their brackets, when none of a group exists).
 */
export function parseCitations(text: string, exists: (ref: number) => boolean): CitedSegment[] {
  const out: CitedSegment[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.type === "text") last.text += t;
    else out.push({ type: "text", text: t });
  };
  let at = 0;
  for (const m of text.matchAll(CITATION)) {
    pushText(text.slice(at, m.index));
    at = m.index + m[0].length;
    for (const ref of refsIn(m[1]!)) if (exists(ref)) out.push({ type: "ref", ref });
  }
  pushText(text.slice(at));
  return out;
}

/** A result without its citations, for sending to the chat (others can't open them). */
export function stripCitations(text: string): string {
  return text.replace(/\s?\[(\d+(?:\s*(?:,|–|-)\s*\d+)*)\]/g, "").replace(/[ \t]+$/gm, "");
}
