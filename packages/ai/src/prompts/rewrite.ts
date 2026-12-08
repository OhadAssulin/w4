// Rewrite your own draft. Only the draft is sent (plus one-to-one or group, for the tone).

import { languageName } from "../lang";
import { budgetFor, material, system, type Prompt } from "./common";

export const REWRITE_STYLES = ["fix", "shorter", "clearer", "friendlier", "formal", "translate", "custom"] as const;
export type RewriteStyle = (typeof REWRITE_STYLES)[number];

const ASKS: Record<Exclude<RewriteStyle, "translate" | "custom">, string> = {
  fix: "Fix spelling, grammar and punctuation. Change as little as possible.",
  shorter: "Make it shorter. Keep every point that matters.",
  clearer: "Make it clearer and easier to follow.",
  friendlier: "Make it friendlier and warmer.",
  formal: "Make it more formal.",
};

export interface RewriteInput {
  text: string;
  style: RewriteStyle;
  /** "Make it…": the instruction you typed. */
  instruction?: string | null;
  /** Translate to: a language tag. */
  target?: string | null;
  group: boolean;
}

function askFor(input: RewriteInput): string {
  if (input.style === "translate") return `Translate it into ${languageName(input.target ?? "en")}.`;
  if (input.style === "custom") return `Rewrite it as the writer asks: ${material(input.instruction ?? "", "instruction")}`;
  return ASKS[input.style];
}

export function rewrite(input: RewriteInput): Prompt {
  const task =
    `This is a draft message I'm about to send ${input.group ? "to a group" : "to one person"}.\n${material(input.text, "draft")}\n\n` +
    `${askFor(input)}\n\nKeep every @Name exactly as written, and keep links, code, emoji and markdown. ` +
    (input.style === "translate" ? "" : "Stay in the draft's language. ") +
    "Reply with only the new text: no quotes around it, no preamble, no explanation.";
  return {
    system: system("You help someone edit a message they're writing. The draft is theirs; the instruction too."),
    messages: [{ role: "user", content: task }],
    maxTokens: budgetFor(input.text.length * 2, 300, 8000),
    output: "text",
  };
}

const QUOTES: [string, string][] = [['"', '"'], ["“", "”"], ["'", "'"], ["«", "»"], ["„", "“"], ["```", "```"]];

/** Undo the habits of models: a "Here's the rewrite:" line, or quotes wrapping the whole reply. */
export function cleanRewrite(reply: string): string {
  let text = reply.trim().replace(/^(?:here(?:'s| is)[^\n:]{0,60}:)\s*\n+/i, "");
  for (const [open, close] of QUOTES) {
    const inner = text.slice(open.length, text.length - close.length);
    if (text.length > open.length + close.length && text.startsWith(open) && text.endsWith(close) && !inner.includes(close)) {
      text = inner.trim();
      break;
    }
  }
  return text;
}

/** Replace [start, end) of the draft with the rewrite (the whole draft when nothing was selected). */
export function spliceRewrite(draft: string, start: number, end: number, replacement: string): string {
  if (start === end) return replacement;
  return draft.slice(0, start) + replacement + draft.slice(end);
}

/** The picked mentions whose "@Name" is no longer in the text. */
export function droppedMentions(names: readonly string[], text: string): string[] {
  return names.filter((name) => !text.includes(`@${name}`));
}
