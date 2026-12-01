// Capabilities Web4 ships (MCP servers the gateway provides as builtin:<name>).
import type { z } from "zod";
import type { CapabilityManifest } from "@w4/events";

const WEB4 = { name: "Web4", verified: true };

export const FIRST_PARTY_CAPABILITIES: z.input<typeof CapabilityManifest>[] = [
  {
    id: "price-history",
    name: "Price history",
    tagline: "Price trends and deal checks for products and services.",
    icon: "chart-line",
    mcpUrl: "builtin:price-history",
    publisher: WEB4,
    pricing: { type: "free", label: "Free" },
    suggestedFor: ["scout", "cartwise"],
  },
  {
    id: "web-research",
    name: "Web research",
    tagline: "Searches the web and reads sources, with citations.",
    icon: "globe",
    mcpUrl: "builtin:web-research",
    publisher: WEB4,
    pricing: { type: "free", label: "Free" },
    suggestedFor: ["scout", "quantum-analyst", "counsel"],
  },
  {
    id: "calendar-planner",
    name: "Calendar planner",
    tagline: "Availability grids, time-zone maths and scheduling helpers.",
    icon: "calendar",
    mcpUrl: "builtin:calendar-planner",
    publisher: WEB4,
    pricing: { type: "free", label: "Free" },
    suggestedFor: ["glory", "tempo"],
  },
  {
    id: "markets",
    name: "Markets",
    tagline: "Quotes, charts and market context (sample data in development).",
    icon: "trending-up",
    mcpUrl: "builtin:markets",
    publisher: WEB4,
    pricing: { type: "sample", label: "Free sample" },
    suggestedFor: ["quantum-analyst"],
  },
];
