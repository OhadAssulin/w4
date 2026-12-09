// What a message refers to with @, besides people: the conversation's apps
// ("@Hotel shortlist") and one agent's ability ("@Noa:shortlist"). Sent as
// content key "w4.refs" next to m.mentions, which names the agents involved
// so they answer under the usual rules.
import { z } from "zod";
import { ABILITY_NAME_RE } from "./agents.js";
import { W4 } from "./types.js";

/** An app in this room, picked from the @ menu. */
export const AppRef = z.object({
  /** The app card's event id. */
  eventId: z.string().max(255),
  /** Its title when picked (the live card's wins). */
  title: z.string().max(120),
  /** The app's agent (the card's sender): the one who can change it. */
  agent: z.string().max(255),
});
export type AppRef = z.infer<typeof AppRef>;

/** One of an agent's abilities: "@Noa:shortlist". */
export const AbilityRef = z.object({
  agent: z.string().max(255),
  name: z.string().regex(ABILITY_NAME_RE),
});
export type AbilityRef = z.infer<typeof AbilityRef>;

export const MAX_APP_REFS = 8;

export const MessageRefs = z.object({
  apps: z.array(AppRef).max(MAX_APP_REFS).default([]),
  /** At most one ability per message. */
  ability: AbilityRef.optional(),
});
export type MessageRefs = z.infer<typeof MessageRefs>;

/** The refs on a message's content, or null when it has none (or they don't parse). */
export function refsOf(content: Record<string, unknown>): MessageRefs | null {
  const raw = content[W4.REFS_KEY];
  if (raw === undefined) return null;
  const parsed = MessageRefs.safeParse(raw);
  return parsed.success && (parsed.data.apps.length || parsed.data.ability) ? parsed.data : null;
}
