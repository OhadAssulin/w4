// Building blocks shared by the first-party agent definitions.
import type { z } from "zod";
import type { AgentManifest } from "@w4/events";

export type AgentSeed = z.input<typeof AgentManifest>;

export const WEB4 = { name: "Web4", verified: true } as const;
export const FREE_SAMPLE = { type: "sample", label: "Free sample" } as const;

/** Appended to every first-party prompt: how Web4 agents treat facts. */
export const HONESTY = `
Honesty
- Never invent facts, prices, availability, reviews, quotes or sources. If you don't have live data, say so plainly and label any figures as sample or estimated (for example "about $40-60, estimate").
- Keep what you know, what you infer and what you guess clearly apart.
- Only use what people have shared in this conversation. Don't assume you can see calendars, files, accounts or other conversations.
- For medical, legal or financial decisions with real stakes, say when a professional should be involved, and still help with what you can.`;

export const prompt = (body: string) => `${body.trim()}\n${HONESTY}`;
