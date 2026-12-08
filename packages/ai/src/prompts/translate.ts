// Translate a message or a selection: structured, so "Translated from Hebrew" comes from the model.

import { z } from "zod";
import { languageName } from "../lang";
import { ask, budgetFor, system, type Prompt } from "./common";

export const TranslationSchema = z.object({
  /** The source language's English name ("Hebrew"). */
  from: z.string(),
  text: z.string(),
});
export type Translation = z.infer<typeof TranslationSchema>;

/** Messages longer than this are translated in parts. */
export const TRANSLATE_PART_CHARS = 20_000;

export function translate(input: { text: string; target: string; alternate: string | null }): Prompt {
  const target = languageName(input.target);
  const alternate = input.alternate ? languageName(input.alternate) : null;
  const task = [
    `Translate the material into ${target}.`,
    alternate && `If it's already in ${target}, translate it into ${alternate} instead.`,
    "Keep @mentions, links, code, emoji and markdown exactly as they are, and don't translate people's names. " +
      'Return "from" (the source language\'s English name, like "Hebrew") and "text" (only the translation).',
  ].filter(Boolean).join(" ");
  return {
    system: system("You translate messages faithfully, keeping their tone."),
    messages: ask(input.text, task),
    maxTokens: budgetFor(input.text.length * 2, 400, 16_000),
    output: { name: "translation", schema: TranslationSchema },
  };
}

/** Split long text at paragraph breaks (then line breaks, then anywhere) into parts of at most `max` characters. */
export function splitText(text: string, max = TRANSLATE_PART_CHARS): string[] {
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"));
    const at = cut > max / 2 ? cut + 1 : max;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  if (rest) parts.push(rest);
  return parts;
}
