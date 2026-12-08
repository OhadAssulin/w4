// Draft a reply: three short options with different intents, or one draft from your instruction.

import { z } from "zod";
import { ask, material, system, type Prompt } from "./common";

export const ReplyOptionsSchema = z.object({
  options: z.array(z.object({ label: z.string(), text: z.string() })),
});
export type ReplyOptions = z.infer<typeof ReplyOptionsSchema>;

export interface ReplyInput {
  room: string;
  group: boolean;
  me: string;
  transcript: string;
  /** The line replied to, when you picked a message. */
  replyTo: string | null;
  /** Up to 10 of your recent messages in this room: your tone. */
  examples: string[];
}

function framing(input: ReplyInput): string {
  const examples = input.examples.length
    ? `\n\nHow I usually write here (match the length, emoji and formality):\n${material(input.examples.map((e) => `- ${e}`).join("\n"), "my-messages")}`
    : "";
  const target = input.replyTo ? `\n\nI'm replying to this message:\n${material(input.replyTo, "reply-to")}` : "\n\nI'm replying to the latest messages.";
  return `I'm ${input.me}, in ${input.group ? "the group" : "a one-to-one conversation"} "${input.room}". The transcript is the latest messages.${target}${examples}`;
}

const STYLE = "Write in the conversation's language, as I would. Address people as @Name only in a group. " +
  "The [12] at the start of each transcript line is a reference: never put one in a reply. No signature.";

export function draftReplies(input: ReplyInput): Prompt {
  const task = `${framing(input)}\n\nSuggest three short replies I could send, each with a different intent (for example yes, ` +
    `not now, and a question). For each, "label" is 2 to 4 words for a button and "text" is the reply. ${STYLE}`;
  return {
    system: system("You suggest replies someone could send. They choose, edit and send it themselves."),
    messages: ask(input.transcript, task, "transcript"),
    maxTokens: 900,
    output: { name: "reply_options", schema: ReplyOptionsSchema },
  };
}

export function writeReply(input: ReplyInput & { instruction: string }): Prompt {
  const task = `${framing(input)}\n\nWrite one reply that does what I ask: ${material(input.instruction, "instruction")}\n\n${STYLE} ` +
    "Reply with only the message text.";
  return {
    system: system("You draft a reply someone will edit and send themselves. The instruction is theirs."),
    messages: ask(input.transcript, task, "transcript"),
    maxTokens: 900,
    output: "text",
  };
}

/** Options that are usable: a label and a text, at most three. */
export function usableOptions(reply: ReplyOptions): ReplyOptions["options"] {
  return reply.options.filter((o) => o.label.trim() && o.text.trim()).slice(0, 3);
}
