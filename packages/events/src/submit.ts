// What people fill in inside an app, sent to the app's agent (the w4_submit
// host tool). The values are saved in the app's shared state before the agent
// hears of them, so every copy of the app knows they were sent. The agent then
// answers in the app (under `results`) or in the conversation, as it sees fit.
//
// Shared-state convention for apps that submit:
//   submissions[userId]  what that person sent last (Submission)
//   results[userId]      what the agent answered them in the app (SubmitResult)
import { z } from "zod";

/** Answers travel in a Matrix event (64 KB at most) and in the app's shared state. */
export const MAX_SUBMIT_BYTES = 16_000;

/** One input's value: text, a number, on/off, or the options picked. */
export const SubmitValue = z.union([z.string().max(4000), z.number(), z.boolean(), z.array(z.string().max(500)).max(50), z.null()]);
export type SubmitValue = z.infer<typeof SubmitValue>;

/** Arguments of w4_submit. */
export const SubmitArgs = z
  .object({
    /** Input id → value (e.g. { traits: ["curious", "organised"], deliver: "app" }). */
    values: z.record(z.string().max(64), SubmitValue),
    /** Which form, when the app has several. */
    form: z.string().max(64).optional(),
    /** The answers as people read them ("Which sound like you? Curious, Organised"), written by the app. */
    summary: z.string().max(6000).optional(),
  })
  .refine((a) => JSON.stringify(a).length <= MAX_SUBMIT_BYTES, { message: `The answers are too long (more than ${MAX_SUBMIT_BYTES} bytes).` });
export type SubmitArgs = z.infer<typeof SubmitArgs>;

/** What the app's state keeps for each person who submitted (`submissions[userId]`). */
export const Submission = z.object({
  values: z.record(z.string(), SubmitValue),
  form: z.string().optional(),
  summary: z.string().optional(),
  /** When it was sent (ms since epoch). */
  at: z.number(),
});
export type Submission = z.infer<typeof Submission>;

/** One scored line of a result ("Openness 78: loves new ideas"). */
export const ResultItem = z.object({
  label: z.string().min(1).max(60),
  /** 0–100, drawn as a bar. */
  score: z.number().min(0).max(100).optional(),
  note: z.string().max(300).optional(),
});

/**
 * What the agent answered someone in the app (`results[userId]`). Apps show it
 * to that person; `inChat` says the answer went to the conversation instead.
 */
export const SubmitResult = z.object({
  title: z.string().max(120).optional(),
  /** Paragraphs, separated by blank lines. */
  text: z.string().max(4000).optional(),
  items: z.array(ResultItem).max(12).optional(),
  /** The answer is a message in the conversation, not here. */
  inChat: z.boolean().optional(),
  at: z.number().optional(),
});
export type SubmitResult = z.infer<typeof SubmitResult>;
