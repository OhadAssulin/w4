// Action items and dates: who does what by when, and the dates people agreed on.

import { z } from "zod";
import { ask, CITE, system, type Prompt } from "./common";

export const ActionItemsSchema = z.object({
  items: z.array(z.object({
    what: z.string(),
    who: z.string().nullable(),
    /** An ISO date or date-time, or null when it wasn't said clearly. */
    due: z.string().nullable(),
    ref: z.number(),
  })),
  events: z.array(z.object({
    title: z.string(),
    start: z.string(),
    end: z.string().nullable(),
    allDay: z.boolean(),
    location: z.string().nullable(),
    ref: z.number(),
  })),
});
export type ActionItems = z.infer<typeof ActionItemsSchema>;

export interface ActionItemsInput {
  room: string;
  /** Now, as an ISO date-time, and your time zone: "Friday" is resolved from when each line was said. */
  now: string;
  timeZone: string;
}

function task(input: ActionItemsInput, fromNotes: boolean): string {
  return (
    `${fromNotes ? "These are notes on" : "This is"} the conversation "${input.room}". Now is ${input.now} (${input.timeZone}).\n` +
    "Find:\n" +
    '- "items": tasks someone took on or was asked to do. "what" is a short imperative ("Book the venue"); "who" is the name as it ' +
    'appears, or null; "due" is an ISO date (2026-12-12) or date-time (2026-12-12T18:00) or null.\n' +
    '- "events": meetings, calls, trips and deadlines people agreed on. "start" and "end" are ISO dates or local date-times in ' +
    `${input.timeZone}; "allDay" is true when there's no time.\n` +
    "Resolve relative dates (\"Friday\", \"tomorrow\") from the date of the line that says them, not from today. When a date " +
    "isn't clear, use null and keep the words in \"what\" (\"next week-ish\"). \"ref\" is the number of the line it comes from. " +
    "Leave out things that were only suggested and then rejected, and things already done. Empty lists are fine."
  );
}

export function actionItems(input: ActionItemsInput & { transcript: string }): Prompt {
  return {
    system: system("You find tasks and dates in conversations.", CITE),
    messages: ask(input.transcript, task(input, false), "transcript"),
    maxTokens: 4000,
    output: { name: "action_items", schema: ActionItemsSchema },
  };
}

export function actionItemsFromNotes(input: ActionItemsInput & { notes: string[] }): Prompt {
  const notes = input.notes.map((n, i) => `## Part ${i + 1}\n${n}`).join("\n\n");
  return {
    system: system("You find tasks and dates in conversations.", CITE),
    messages: ask(notes, task(input, true), "notes"),
    maxTokens: 4000,
    output: { name: "action_items", schema: ActionItemsSchema },
  };
}

/** Drop what the card can't show: items without "what", events without a start. Trim the rest. */
export function usableActionItems(result: ActionItems): ActionItems {
  return {
    items: result.items.map((i) => ({ ...i, what: i.what.trim(), who: i.who?.trim() || null, due: i.due?.trim() || null })).filter((i) => i.what),
    events: result.events.map((e) => ({ ...e, title: e.title.trim(), start: e.start.trim() })).filter((e) => e.title && e.start),
  };
}
