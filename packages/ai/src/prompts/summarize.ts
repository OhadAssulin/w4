// Summaries: of selected text, of a conversation (one pass, or map-reduce through notes), and updates.

import { ask, budgetFor, CITE, system, type Prompt } from "./common";

export interface TextSource {
  kind: "messages" | "page";
  room?: string | null;
  senders?: string[] | null;
  title?: string | null;
  url?: string | null;
}

function describe(source: TextSource): string {
  if (source.kind === "page") {
    return `Text selected on a web page${source.title ? ` titled "${source.title}"` : ""}${source.url ? ` (${source.url})` : ""}.`;
  }
  const who = source.senders?.length ? `, written by ${source.senders.join(", ")}` : "";
  return `Text selected from messages${source.room ? ` in the conversation "${source.room}"` : ""}${who}.`;
}

export function summarizeText(input: { text: string; source: TextSource; truncated: boolean }): Prompt {
  const task = [
    describe(input.source),
    input.truncated ? "The selection was cut to fit; say so in one short line at the end." : "",
    "Summarize it in the language it's written in. Start with the gist in one or two sentences, then a few bullets " +
      "if there's more worth keeping. Keep names as written and keep links. Markdown, no title, no preamble.",
  ].filter(Boolean).join("\n");
  return {
    system: system("You summarize text for the person reading it."),
    messages: ask(input.text, task, input.source.kind === "page" ? "page" : "messages"),
    maxTokens: budgetFor(input.text.length / 3, 500, 1500),
    output: "text",
  };
}

const SECTIONS =
  "Write, in the conversation's main language:\n" +
  "1. An overview of two or three sentences.\n" +
  "2. **Decisions**: what was agreed.\n" +
  "3. **Open questions**: what's still undecided or unanswered.\n" +
  "4. **Action items**: who does what, by when if it was said.\n" +
  "Bullets under each heading; leave out a heading with nothing under it. Use names as they appear, keep links, no preamble.";

export interface ConversationInput {
  room: string;
  /** How many messages the transcript covers, for the prompt's framing. */
  count: number;
  thread?: string | null;
}

function scope(input: ConversationInput): string {
  const what = input.thread ? `the thread "${input.thread}" in the conversation "${input.room}"` : `the conversation "${input.room}"`;
  return `Below is ${what}: ${input.count} messages, oldest first.`;
}

export function summarizeConversation(input: ConversationInput & { transcript: string }): Prompt {
  return {
    system: system("You summarize conversations for one of their participants.", CITE),
    messages: ask(input.transcript, `${scope(input)}\n\n${SECTIONS}`, "transcript"),
    maxTokens: 3000,
    output: "text",
  };
}

/** The map step: dense notes on one part of a long conversation, keeping refs, so the reduce step can cite. */
export function notesOnPart(input: { room: string; part: number; of: number; transcript: string; focus?: string | null }): Prompt {
  const task =
    `This is part ${input.part} of ${input.of} of the conversation "${input.room}". Write dense notes on it for a later summary: ` +
    "every decision, open question, request, commitment (who, what, by when, and the date it was said), planned date or event, " +
    `and anything important.${input.focus ? ` ${input.focus}` : ""} Keep names as written. Keep the line references, like [12], ` +
    "after each note. Notes only, no introduction.";
  return {
    system: system("You take notes on part of a long conversation.", CITE),
    messages: ask(input.transcript, task, "transcript"),
    maxTokens: 2500,
    output: "text",
  };
}

export function summarizeFromNotes(input: ConversationInput & { notes: string[] }): Prompt {
  const notes = input.notes.map((n, i) => `## Part ${i + 1}\n${n}`).join("\n\n");
  const task = `These are notes on consecutive parts of the conversation "${input.room}" (${input.count} messages). ` +
    `Combine them into one summary.\n\n${SECTIONS}\n\nKeep the references from the notes, like [12].`;
  return {
    system: system("You summarize conversations for one of their participants.", CITE),
    messages: ask(notes, task, "notes"),
    maxTokens: 3000,
    output: "text",
  };
}

/** Update: the previous summary plus only the messages since. */
export function updateSummary(input: ConversationInput & { previous: string; transcript: string }): Prompt {
  const task = `Here's your earlier summary of the conversation "${input.room}", then ${input.count} messages sent since. ` +
    `Write the updated summary of the whole conversation.\n\n${SECTIONS}\n\nKeep the earlier summary's references.`;
  return {
    system: system("You summarize conversations for one of their participants.", CITE),
    messages: ask(`# Earlier summary\n${input.previous}\n\n# New messages\n${input.transcript}`, task, "transcript"),
    maxTokens: 3000,
    output: "text",
  };
}
