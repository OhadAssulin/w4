// Catch me up: what happened since your read marker, with what concerns you first.

import { ask, CITE, system, type Prompt } from "./common";

export interface CatchUpInput {
  room: string;
  /** Your display name, so the model can tell what's addressed to you. */
  me: string;
  /** New messages (the transcript's "New since you last read" section). */
  count: number;
}

function task(input: CatchUpInput): string {
  return (
    `I'm ${input.me}. I missed ${input.count} messages in the conversation "${input.room}". The transcript has a few messages ` +
    "I'd already read, for context, then the new ones. Catch me up on the new ones, in the conversation's main language:\n" +
    `1. **For you**: messages that mention me (@${input.me}), questions to me, and replies to my messages. Leave this out if there are none.\n` +
    "2. **Decisions** and **Open questions**.\n" +
    "3. **The rest**, briefly.\n" +
    "Bullets; leave out a heading with nothing under it. Use names as they appear, keep links, no preamble."
  );
}

export function catchUp(input: CatchUpInput & { transcript: string }): Prompt {
  return {
    system: system("You catch someone up on a conversation they missed.", CITE),
    messages: ask(input.transcript, task(input), "transcript"),
    maxTokens: 2500,
    output: "text",
  };
}

export function catchUpFromNotes(input: CatchUpInput & { notes: string[] }): Prompt {
  const notes = input.notes.map((n, i) => `## Part ${i + 1}\n${n}`).join("\n\n");
  return {
    system: system("You catch someone up on a conversation they missed.", CITE),
    messages: ask(notes, `${task(input)}\n\nThese are notes on the new messages, in order. Keep their references, like [12].`, "notes"),
    maxTokens: 2500,
    output: "text",
  };
}

/** What the map step should keep for a catch-up. */
export function catchUpFocus(me: string): string {
  return `Note everything that mentions ${me} (@${me}), asks ${me} something, or replies to ${me}.`;
}
