// Which model handles a turn. Deliberately simple and predictable:
//  - the fast model (W4_FAST_MODEL) for routine chat: greetings, thanks,
//    short follow-ups;
//  - the default model (W4_DEFAULT_MODEL or the manifest's model) for
//    anything that may build or change an app, compare/plan/decide, long
//    or multi-part messages, requests from inside apps, and money.
// A manifest that pins a model always gets that model.
import type { Effort } from "../llm/types.js";
import type { Trigger } from "./context.js";

export interface RouteInput {
  trigger: Trigger;
  openApps: number;
  manifestModel?: string;
  defaultModel: string;
  fastModel: string;
}

export interface Route {
  model: string;
  effort: Effort;
  maxTokens: number;
  reason: string;
}

const COMPLEX =
  /\b(compare|comparison|vs\.?|versus|options?|shortlist|recommend|which (one|should)|choose|pick|plan|planning|itinerary|schedule|when can|find a time|vote|poll|budget|under \$?\d|\$\s?\d|price|deal|buy|purchase|spend|mandate|subscription|dashboard|briefing|summary|summari[sz]e|report|track|organi[sz]e|list|table|app|filter|sort|update|add|remove|change|research|sources?|analy[sz]e|explain|why|how)\b/i;

export function routeTurn(input: RouteInput): Route {
  const strong = { model: input.manifestModel ?? input.defaultModel, effort: "medium" as const, maxTokens: 32_000 };
  if (input.manifestModel) return { ...strong, reason: "manifest model" };
  const t = input.trigger;
  if (t.kind === "app_call") return { ...strong, reason: "request from an app" };
  if (t.kind === "approval") return { model: input.fastModel, effort: "low", maxTokens: 8_000, reason: "approval follow-up" };
  const text = t.text.trim();
  if (text.length > 220) return { ...strong, reason: "long message" };
  if (COMPLEX.test(text)) return { ...strong, reason: "may need an app or careful answer" };
  if ((text.match(/\?/g) ?? []).length > 1) return { ...strong, reason: "several questions" };
  return { model: input.fastModel, effort: "low", maxTokens: 8_000, reason: "routine reply" };
}
