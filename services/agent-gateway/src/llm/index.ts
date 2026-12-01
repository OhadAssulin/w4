// "provider:model" strings → provider instances.
import type { LlmProvider } from "./types.js";
import { AnthropicProvider } from "./providers/anthropic.js";
import { OpenAiProvider } from "./providers/openai.js";
import { MockProvider } from "./providers/mock.js";

export * from "./types.js";

export interface ModelRef {
  provider: string;
  model: string;
}

export function parseModel(spec: string, fallbackProvider = "anthropic"): ModelRef {
  const i = spec.indexOf(":");
  if (i <= 0) return { provider: fallbackProvider, model: spec };
  return { provider: spec.slice(0, i), model: spec.slice(i + 1) };
}

export interface ProviderOptions {
  anthropicFallbacks?: boolean;
  onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
}

export class ProviderRegistry {
  private cache = new Map<string, LlmProvider>();

  constructor(
    private readonly opts: ProviderOptions = {},
    overrides: Record<string, LlmProvider> = {},
  ) {
    for (const [name, p] of Object.entries(overrides)) this.cache.set(name, p);
  }

  get(provider: string): LlmProvider {
    const hit = this.cache.get(provider);
    if (hit) return hit;
    let p: LlmProvider;
    if (provider === "anthropic") p = new AnthropicProvider({ fallbacks: this.opts.anthropicFallbacks, onRetry: this.opts.onRetry });
    else if (provider === "openai") p = new OpenAiProvider();
    else if (provider === "mock") p = new MockProvider();
    else throw new Error(`Unknown LLM provider "${provider}" (use anthropic:, openai: or mock:)`);
    this.cache.set(provider, p);
    return p;
  }

  resolve(spec: string): { provider: LlmProvider; model: string; providerName: string } {
    const ref = parseModel(spec);
    return { provider: this.get(ref.provider), model: ref.model, providerName: ref.provider };
  }
}
