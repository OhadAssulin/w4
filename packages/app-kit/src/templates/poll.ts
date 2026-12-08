// "poll" template — a group plan with options everyone votes on
// (Weekend planner in the W4 demo). Multiplayer: per-person votes under
// `votes[userId]` (an option id, or `{ optionId: true }` when `multiple`),
// shared plan fields under `fieldValues`.
import { z } from "zod";
import { ArtSchema, CreditSchema, IconName, ImageSchema } from "./shared.js";
import { POLL_BODY } from "./poll-body.js";
import type { TemplateDefinition } from "./types.js";

const PollOption = z.object({
  id: z.string().describe("Stable id, e.g. 'oat-oak'."),
  name: z.string(),
  price: z.number().nonnegative().optional().describe("Price in major units of `currency`."),
  priceUnit: z.string().default("/ person").describe("Shown after the price, e.g. '/ person', '/ night'."),
  blurb: z.string().default("").describe("One sentence on why it works for the group."),
  facts: z
    .array(z.object({ icon: IconName.default("pin").describe("pin, clock, car, walk, bike, parking, leaf, star, access, calendar, info"), text: z.string() }))
    .default([])
    .describe("Short facts with icons, e.g. { icon: 'bike', text: '12 min by bike' }."),
  action: z
    .object({ label: z.string(), prompt: z.string().describe("Sent to you (the agent) when tapped.") })
    .optional()
    .describe("Secondary action, e.g. { label: 'Check availability', prompt: 'Check availability at Oat & Oak for 5 at 9:30' }."),
  image: ImageSchema.optional(),
  credit: CreditSchema.optional(),
  art: ArtSchema.optional(),
});

export const PollData = z.object({
  title: z.string().default("Group plan").describe("App title, e.g. 'Weekend planner'."),
  eyebrow: z.string().default("").describe("Tiny caps line above the heading, e.g. 'Good people. A simple plan.'"),
  heading: z.string().describe("Big heading, e.g. 'Saturday starts here.'"),
  subtitle: z.string().default(""),
  plan: z
    .object({
      title: z.string().describe("e.g. '9:30 breakfast'"),
      detail: z.string().default("").describe("Why it works, e.g. 'Enough time to get Leo home before 11:30.'"),
      badge: z.string().default("Sample plan").describe("Say 'Sample plan' unless it is confirmed."),
      icon: IconName.default("calendar"),
    })
    .optional()
    .describe("The proposed plan, highlighted in a warm box."),
  fields: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        type: z.enum(["date", "time", "number", "text", "checkbox"]).default("text"),
        value: z.union([z.string(), z.number(), z.boolean()]).optional(),
      }),
    )
    .default([])
    .describe("Shared editable plan details (date, budget per person, step-free access…)."),
  constraints: z
    .array(z.object({ who: z.string().describe("Person's display name"), text: z.string() }))
    .default([])
    .describe("What each person asked for in the chat, e.g. { who: 'Noa', text: 'vegan options' }."),
  listTitle: z.string().default("The shortlist"),
  currency: z.string().length(3).default("USD"),
  multiple: z.boolean().default(false).describe("Let each person vote for several options."),
  options: z.array(PollOption).min(2).max(8),
  votes: z
    .record(z.string(), z.string())
    .default({})
    .describe("Votes already stated in chat: user id → option id. Usually empty."),
  footer: z.string().default("").describe("Small closing line, e.g. 'Coordinated by Yael'."),
});
export type PollData = z.infer<typeof PollData>;

const example: PollData = {
  title: "Weekend planner",
  eyebrow: "Good people. A simple plan.",
  heading: "Saturday starts here.",
  subtitle: "Breakfast with the crew, without the back-and-forth.",
  plan: { title: "9:30 breakfast", detail: "Enough time to get Leo home before 11:30.", badge: "Sample plan", icon: "calendar" },
  fields: [
    { id: "date", label: "Date", type: "date", value: "2026-09-19" },
    { id: "budget", label: "Budget per person ($)", type: "number", value: 30 },
    { id: "stepfree", label: "Step-free access", type: "checkbox", value: false },
  ],
  constraints: [
    { who: "Noa", text: "vegan options" },
    { who: "Maya", text: "outdoors and central" },
    { who: "Dani", text: "after 9:15, parking preferred" },
    { who: "Leo", text: "home by 11:30" },
  ],
  listTitle: "The shortlist",
  currency: "USD",
  multiple: false,
  options: [
    {
      id: "oat-oak", name: "Oat & Oak", price: 24, priceUnit: "/ person", blurb: "Patio seats, vegan breakfast, central location.",
      facts: [{ icon: "bike", text: "12 min by bike" }, { icon: "parking", text: "No dedicated parking" }],
      action: { label: "Check availability", prompt: "Check availability at Oat & Oak for 5 people at 9:30 on Saturday" },
      art: { tone: "sage", caps: false, motif: "none" },
    },
    {
      id: "early-bird", name: "Early Bird", price: 18, priceUnit: "/ person", blurb: "Quick service. One step at the entrance.",
      facts: [{ icon: "walk", text: "8 min walk" }, { icon: "parking", text: "Parking nearby" }],
      action: { label: "Check availability", prompt: "Check availability at Early Bird for 5 people at 9:30 on Saturday" },
      art: { tone: "peach", caps: true, motif: "none" },
    },
    {
      id: "parkside", name: "Parkside", price: 28, priceUnit: "/ person", blurb: "Outdoor tables and nearby parking.",
      facts: [{ icon: "car", text: "15 min by car" }, { icon: "parking", text: "Parking nearby" }],
      action: { label: "Check availability", prompt: "Check availability at Parkside for 5 people at 9:30 on Saturday" },
      art: { tone: "sky", caps: false, motif: "none" },
    },
  ],
  votes: { "@noa:w4.local": "oat-oak", "@maya:w4.local": "oat-oak", "@leo:w4.local": "early-bird" },
  footer: "Coordinated by Yael · sample venues, not booked",
};

export const pollTemplate: TemplateDefinition<PollData> = {
  name: "poll",
  description:
    "A group plan everyone can vote on: heading, the proposed plan, what each person asked for, shared " +
    "plan fields, and option cards with per-person votes. Use when several people must agree (where to eat, " +
    "dates, trips, gifts).",
  schema: PollData as unknown as z.ZodType<PollData>,
  icon: "users",
  body: POLL_BODY,
  initialState: (d) => ({
    ...d,
    fieldValues: Object.fromEntries(d.fields.filter((f) => f.value !== undefined).map((f) => [f.id, f.value])),
    votes: d.multiple ? Object.fromEntries(Object.entries(d.votes).map(([u, o]) => [u, { [o]: true }])) : d.votes,
  }),
  title: (d) => d.title,
  summary: (d) => `${d.options.length} options · vote for your favourite`,
  example,
};
