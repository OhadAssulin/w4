// builtin:web-research — Anthropic's server-side web search when the agent
// runs on Anthropic and W4_WEB_SEARCH=on; otherwise it reports itself
// unavailable (the model is told so in its context instead of guessing).
import type { CapabilityManifest } from "@w4/events";
import { textResult, type Capability } from "../types.js";

export function webResearchCapability(manifest: CapabilityManifest, enabled: boolean): Capability {
  const available = (provider: string) => enabled && provider === "anthropic";
  return {
    id: manifest.id,
    manifest,
    availability(provider) {
      return available(provider)
        ? { available: true, note: "use the web_search tool; cite sources" }
        : { available: false, note: "unavailable here: no live web access. Say you can't check live sources and label facts and prices as estimates" };
    },
    serverTools(provider) {
      if (!available(provider)) return [];
      return [{ provider: "anthropic", definition: { type: "web_search_20260209", name: "web_search", max_uses: 5 } }];
    },
    async listTools() {
      return [];
    },
    async callTool(name) {
      return textResult(`Unknown tool ${name}`, undefined, true);
    },
  };
}
