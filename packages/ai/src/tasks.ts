// What the UI asks for: one task per feature, validated where it's run (Electron main behind IPC, the phone
// bridge), with the size caps from plan 1.

import { z } from "zod";
import type { AiFeature } from "./types";
import { REWRITE_STYLES } from "./prompts/rewrite";

/** A selection's cap. Longer selections are cut by the UI, and the card says so. */
export const MAX_SELECTION_CHARS = 200_000;
/** A transcript's cap (all lines together). */
export const MAX_TRANSCRIPT_CHARS = 4_000_000;

const Name = z.string().max(500);
const Lang = z.string().min(2).max(35);
const Lines = z
  .array(z.string().max(MAX_SELECTION_CHARS))
  .max(20_000)
  .refine((lines) => lines.reduce((n, l) => n + l.length, 0) <= MAX_TRANSCRIPT_CHARS, "transcript too long");

/** A follow-up in the AI card: the first answer, then the questions and answers since (ending with a question). */
const FollowUp = z.object({
  answer: z.string().max(200_000),
  turns: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) })).min(1).max(40),
});

const Source = z.object({
  kind: z.enum(["messages", "page"]),
  room: Name.nullable().optional(),
  senders: z.array(Name).max(50).nullable().optional(),
  title: z.string().max(1000).nullable().optional(),
  url: z.string().max(4000).nullable().optional(),
});

export const TaskSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("summarize-text"), text: z.string().max(MAX_SELECTION_CHARS), source: Source, truncated: z.boolean(), followUp: FollowUp.optional() }),
  z.object({
    kind: z.literal("summarize-conversation"), room: Name, thread: Name.nullable(), count: z.number().int().min(0), lines: Lines,
    /** Update: the last summary; `lines` are then the messages since. */
    previous: z.string().max(100_000).nullable(), followUp: FollowUp.optional(),
  }),
  z.object({ kind: z.literal("catch-up"), room: Name, me: Name, count: z.number().int().min(0), lines: Lines, followUp: FollowUp.optional() }),
  z.object({ kind: z.literal("translate"), text: z.string().max(MAX_SELECTION_CHARS), target: Lang, alternate: Lang.nullable() }),
  z.object({
    kind: z.literal("explain"), text: z.string().max(20_000), language: Lang, followUp: FollowUp.optional(),
    context: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("messages"), room: Name, sender: Name, lines: Lines }),
      z.object({ kind: z.literal("page"), title: z.string().max(1000).nullable(), url: z.string().max(4000).nullable(), paragraph: z.string().max(4000) }),
    ]),
  }),
  z.object({
    kind: z.literal("rewrite"), text: z.string().max(50_000), style: z.enum(REWRITE_STYLES),
    instruction: z.string().max(2000).nullable(), target: Lang.nullable(), group: z.boolean(),
  }),
  z.object({
    kind: z.literal("draft-reply"), room: Name, group: z.boolean(), me: Name, lines: Lines, replyTo: z.string().max(MAX_SELECTION_CHARS).nullable(),
    examples: z.array(z.string().max(4000)).max(10), instruction: z.string().max(2000).nullable(),
  }),
  z.object({ kind: z.literal("action-items"), room: Name, lines: Lines, now: z.string().max(40), timeZone: z.string().max(64) }),
]);

export type AiTask = z.infer<typeof TaskSchema>;
export type AiFollowUp = z.infer<typeof FollowUp>;
export type AiTaskKind = AiTask["kind"];

const FEATURE: Record<AiTaskKind, AiFeature> = {
  "summarize-text": "summaries",
  "summarize-conversation": "summaries",
  "catch-up": "catch-up",
  translate: "translate",
  explain: "explain",
  rewrite: "rewrite",
  "draft-reply": "draft-reply",
  "action-items": "action-items",
};

/** The feature switch a task needs. */
export function featureOf(task: Pick<AiTask, "kind">): AiFeature {
  return FEATURE[task.kind];
}
