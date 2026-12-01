// "briefing" template — an editorial dashboard / digest with a budget meter
// (Weekly briefing in the Web4 demo). Multiplayer: shared preference chips
// under `prefsOn`; actions ask the agent.
import { z } from "zod";
import { ChipSchema } from "./shared.js";
import { BRIEFING_BODY } from "./briefing-body.js";
import type { TemplateDefinition } from "./types.js";

const Action = z.object({
  label: z.string(),
  prompt: z.string().describe("Sent to you (the agent) when tapped."),
});

export const BriefingData = z.object({
  title: z.string().default("Briefing").describe("App title, e.g. 'Weekly briefing'."),
  edition: z.string().default("").describe("Tiny caps line top-left, e.g. 'The weekly edition'."),
  issue: z.string().default("").describe("Tiny caps line top-right, e.g. 'Issue 036 · 12 Sep 2026'."),
  kicker: z.string().default("").describe("Caps line above the title, e.g. 'Research. Tools. What comes next.'"),
  heading: z.string().describe("Big serif title, e.g. 'Quantum Weekly'."),
  tagline: z.string().default(""),
  budget: z
    .object({
      label: z.string().default("Budget"),
      limit: z.number().nonnegative().describe("Limit in major units, e.g. 20 for $20."),
      spent: z.number().nonnegative().default(0),
      currency: z.string().length(3).default("USD"),
      cta: Action.optional().describe("Link on the meter, e.g. { label: 'Approve mandate', prompt: 'Approve the $20/month mandate' }."),
    })
    .optional()
    .describe("Budget meter (remaining = limit - spent)."),
  preferences: z.array(ChipSchema).default([]).describe("Shared preference chips, e.g. 'More technical'."),
  callout: z
    .object({ title: z.string(), body: z.string().default(""), action: Action.optional() })
    .optional()
    .describe("Highlighted card with one primary button."),
  hero: z
    .object({ caption: z.string().default(""), seed: z.number().int().default(36) })
    .optional()
    .describe("Generated abstract artwork (dark, concentric rings)."),
  stats: z
    .array(z.object({ label: z.string(), value: z.string(), delta: z.string().optional(), trend: z.enum(["up", "down", "flat"]).default("flat") }))
    .default([])
    .describe("Optional stat tiles, e.g. { label: 'Papers', value: '14', delta: '+3 this week', trend: 'up' }."),
  sections: z
    .array(
      z.object({
        kicker: z.string().default("").describe("e.g. 'The big picture · Research'"),
        title: z.string(),
        body: z.string().default(""),
        items: z
          .array(z.object({ title: z.string(), text: z.string().default(""), meta: z.string().default("").describe("Source, price or date.") }))
          .default([]),
      }),
    )
    .default([]),
  footnote: z.string().default("").describe("Small print, e.g. 'Sample sources; prices are estimates.'"),
});
export type BriefingData = z.infer<typeof BriefingData>;

const example: BriefingData = {
  title: "Weekly briefing",
  edition: "The weekly edition",
  issue: "Issue 036 · 12 Sep 2026",
  kicker: "Research. Tools. What comes next.",
  heading: "Quantum Weekly",
  tagline: "A little less noise. A better understanding.",
  budget: {
    label: "Monthly content budget", limit: 20, spent: 7.2, currency: "USD",
    cta: { label: "Approve mandate", prompt: "I approve the $20 a month content mandate" },
  },
  preferences: [
    { id: "technical", label: "More technical", on: false },
    { id: "hardware", label: "Focus on hardware", on: false },
    { id: "ai", label: "Include AI", on: true },
    { id: "free", label: "Free sources only", on: false },
  ],
  callout: {
    title: "A thoughtful briefing is worth $4.00.",
    body: "Three useful inputs. One skipped duplicate. You set the boundaries.",
    action: { label: "Review mandate", prompt: "Show me the mandate and the three paid inputs" },
  },
  hero: { caption: "Field notes / 036", seed: 36 },
  stats: [
    { label: "Papers read", value: "14", delta: "+3 vs last week", trend: "up" },
    { label: "Paid inputs", value: "$4.00", delta: "3 of 4 bought", trend: "flat" },
    { label: "Noise skipped", value: "27", delta: "duplicates & hype", trend: "down" },
  ],
  sections: [
    {
      kicker: "The big picture · Research",
      title: "A smaller error. A meaningful step.",
      body: "Two groups reported logical qubits that beat their physical ones for longer runs. Small numbers, real progress.",
      items: [
        { title: "Below-threshold error correction, again", text: "A second lab reproduces the result on different hardware.", meta: "Preprint · free" },
        { title: "What 'logical qubit' really means", text: "A specialist explainer worth the $1.50.", meta: "Specialist analysis · $1.50" },
      ],
    },
    {
      kicker: "Developer tools",
      title: "Compilers get practical",
      body: "Open-source toolchains now target three hardware families with one codebase.",
      items: [{ title: "Release notes, summarised", text: "Faster transpilation, better noise models.", meta: "Docs · free" }],
    },
  ],
  footnote: "Sample briefing: sources and prices are illustrative.",
};

export const briefingTemplate: TemplateDefinition<BriefingData> = {
  name: "briefing",
  description:
    "An editorial briefing or dashboard: serif masthead, optional budget meter with a call to action, " +
    "shared preference chips, a highlighted callout, generated hero art, stat tiles and sections of items. " +
    "Use for digests, reports, research summaries, budgets and weekly reviews.",
  schema: BriefingData as unknown as z.ZodType<BriefingData>,
  icon: "newspaper",
  body: BRIEFING_BODY,
  initialState: (d) => ({ ...d, prefsOn: Object.fromEntries(d.preferences.map((p) => [p.id, p.on])) }),
  title: (d) => d.title,
  summary: (d) => d.tagline || `${d.sections.length} sections`,
  example,
};
