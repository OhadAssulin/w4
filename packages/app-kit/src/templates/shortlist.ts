// "shortlist" template — compare options against a budget and filters
// (Guitar Studio in the W4 demo). Multiplayer: shared budget, filters and
// compare set; per-person likes under `likes[userId]`.
import { z } from "zod";
import { ArtSchema, CreditSchema, ChipSchema, ImageSchema, SpecSchema } from "./shared.js";
import { SHORTLIST_BODY } from "./shortlist-body.js";
import type { TemplateDefinition } from "./types.js";

const ShortlistOption = z.object({
  id: z.string().describe("Stable id, e.g. 'alder-s'."),
  name: z.string().describe("Product or option name."),
  price: z.number().nonnegative().describe("Price in major units of `currency` (e.g. 899 for $899)."),
  tag: z.string().optional().describe("Tiny label above the name, e.g. \"Noa's pick\", \"Timeless tone\"."),
  blurb: z.string().default("").describe("One sentence on why it fits."),
  tags: z.array(z.string()).default([]).describe("Ids of the filters this option satisfies."),
  specs: z.array(SpecSchema).default([]).describe("Key facts shown in Details and the Compare table."),
  featured: z.boolean().default(false).describe("Highlight as the top pick."),
  image: ImageSchema.optional(),
  credit: CreditSchema.optional(),
  art: ArtSchema.optional(),
});

export const ShortlistData = z.object({
  title: z.string().default("Shortlist").describe("App title, e.g. 'Guitar Studio'."),
  heading: z.string().optional().describe("Optional heading shown inside the app."),
  itemNoun: z.string().default("options").describe("Plural noun for the items, e.g. 'guitars'."),
  currency: z.string().length(3).default("USD"),
  budget: z
    .object({
      label: z.string().default("Your all-in budget"),
      value: z.number().nonnegative().describe("Current budget."),
      min: z.number().nonnegative().default(0),
      max: z.number().positive().describe("Slider maximum, e.g. ~1.6x the budget."),
      step: z.number().positive().default(50),
      note: z.string().default("").describe("Small centred note, e.g. 'Tax & shipping included'."),
    })
    .optional()
    .describe("Budget slider. Options above it move to 'Outside your preferences'."),
  filters: z.array(ChipSchema).default([]).describe("Preference chips. An option must carry the id of every selected filter in `tags`."),
  sourceLabel: z.string().default("Sample options").describe("Where the data comes from; say 'Sample' or 'Estimated' unless it is live."),
  askName: z.string().optional().describe("Person to ask about an option ('Ask Maya' posts in chat). Omit to ask the agent."),
  agentName: z.string().default("your agent").describe("Your name, used for 'Ask <agent>'."),
  compare: z.array(z.string()).default([]).describe("Option ids pre-selected for comparison."),
  notes: z.array(z.string()).default([]).describe("Short notes for the Details tab (how you picked, caveats)."),
  options: z.array(ShortlistOption).min(1).max(12),
});
export type ShortlistData = z.infer<typeof ShortlistData>;

const example: ShortlistData = {
  title: "Guitar Studio",
  itemNoun: "guitars",
  currency: "USD",
  budget: { label: "Your all-in budget", value: 1200, min: 0, max: 2000, step: 50, note: "Tax & shipping included" },
  filters: [
    { id: "fixed-bridge", label: "Fixed bridge only", on: false },
    { id: "light", label: "Under 3.5 kg", on: true },
    { id: "blues", label: "Blues", on: true },
    { id: "rock", label: "Rock", on: true },
  ],
  sourceLabel: "Two sample providers",
  askName: "Maya",
  agentName: "Noa",
  compare: ["alder-s", "meridian-t"],
  notes: ["Picked for blues and rock and everyday comfort. Prices are sample estimates; check the store before buying."],
  options: [
    {
      id: "alder-s", name: "Alder S", price: 899, tag: "Noa's pick", featured: true,
      blurb: "The most versatile choice at the lowest price.", tags: ["light", "blues", "rock"],
      specs: [{ label: "Pickups", value: "3 single-coil" }, { label: "Bridge", value: "Tremolo" }, { label: "Weight", value: "3.4 kg" }],
      art: { motif: "guitar", tone: "sand", caps: false },
    },
    {
      id: "meridian-t", name: "Meridian T", price: 979, tag: "Timeless tone", featured: false,
      blurb: "Direct blues tones with a stable fixed bridge.", tags: ["fixed-bridge", "light", "blues", "rock"],
      specs: [{ label: "Pickups", value: "2 single-coil" }, { label: "Bridge", value: "Fixed" }, { label: "Weight", value: "3.3 kg" }],
      art: { motif: "guitar", tone: "peach", caps: false },
    },
    {
      id: "studio-hh", name: "Studio HH", price: 1049, tag: "A little more edge", featured: false,
      blurb: "Quiet humbuckers and a strong rock voice.", tags: ["fixed-bridge", "light", "blues", "rock"],
      specs: [{ label: "Pickups", value: "2 humbuckers" }, { label: "Bridge", value: "Fixed" }, { label: "Weight", value: "3.5 kg" }],
      art: { motif: "guitar", tone: "lav", caps: false },
    },
    {
      id: "vintage-lp", name: "Vintage LP", price: 1490, tag: "Over budget", featured: false,
      blurb: "Gorgeous sustain, but heavy.", tags: ["fixed-bridge", "blues", "rock"],
      specs: [{ label: "Pickups", value: "2 humbuckers" }, { label: "Bridge", value: "Fixed" }, { label: "Weight", value: "4.3 kg" }],
      art: { motif: "guitar", tone: "rose", caps: false },
    },
  ],
};

export const shortlistTemplate: TemplateDefinition<ShortlistData> = {
  name: "shortlist",
  description:
    "Compare products or options against a budget and preference filters: option cards with price, " +
    "per-person likes, a shared compare table and an 'outside your preferences' section. Use for shopping, " +
    "choosing a service, picking between plans.",
  schema: ShortlistData as unknown as z.ZodType<ShortlistData>,
  icon: "list-checks",
  body: SHORTLIST_BODY,
  initialState: (d) => ({
    ...d,
    budgetValue: d.budget?.value ?? null,
    filtersOn: Object.fromEntries(d.filters.map((f) => [f.id, f.on])),
    compare: Object.fromEntries(d.compare.map((id) => [id, true])),
    likes: {},
  }),
  title: (d) => d.title,
  summary: (d) => `${d.options.length} ${d.itemNoun} matching your preferences`,
  example,
};
