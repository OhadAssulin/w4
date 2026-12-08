// Explain a term, code or a quote, in the context it appeared in.

import { languageName } from "../lang";
import { material, system, type Prompt } from "./common";

export type ExplainContext =
  | { kind: "messages"; room: string; sender: string; transcript: string }
  | { kind: "page"; title: string | null; url: string | null; paragraph: string };

function contextBlock(c: ExplainContext): string {
  if (c.kind === "messages") {
    return `It was written by ${c.sender} in the conversation "${c.room}". The messages before it:\n${material(c.transcript, "transcript")}`;
  }
  const where = [c.title && `"${c.title}"`, c.url].filter(Boolean).join(", ");
  return `It's on a web page${where ? ` (${where})` : ""}. The paragraph around it:\n${material(c.paragraph, "page")}`;
}

export function explain(input: { text: string; context: ExplainContext; language: string }): Prompt {
  const task =
    `Explain this, in ${languageName(input.language)}:\n${material(input.text, "selection")}\n\n${contextBlock(input.context)}\n\n` +
    "Answer in two to four sentences. For a term: what it means here, and in general. For code: what it does. For a quote: " +
    "who and what it refers to, when the context says. If the context doesn't explain it, say so instead of guessing. No preamble.";
  return {
    system: system("You explain things people come across in conversations and on web pages."),
    messages: [{ role: "user", content: task, cache: true }],
    maxTokens: 700,
    output: "text",
  };
}
