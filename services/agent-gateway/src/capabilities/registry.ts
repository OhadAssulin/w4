// Resolves capability ids (from the agent manifest and the room's
// w4.agent.capabilities state) to live Capability instances.
import type { CapabilityManifest } from "@w4/events";
import type { Logger } from "@w4/agent-sdk";
import type { RegistrySource } from "../registry/types.js";
import type { Capability } from "./types.js";
import { McpCapability } from "./mcp.js";
import { priceHistoryCapability } from "./builtin/price-history.js";
import { calendarPlannerCapability } from "./builtin/calendar-planner.js";
import { marketsCapability } from "./builtin/markets.js";
import { webResearchCapability } from "./builtin/web-research.js";

const MANIFEST_TTL_MS = 60_000;

export interface CapabilityRegistryOptions {
  webSearch: boolean;
}

export function createBuiltin(manifest: CapabilityManifest, opts: CapabilityRegistryOptions): Capability | null {
  switch (manifest.mcpUrl) {
    case "builtin:price-history":
      return priceHistoryCapability(manifest);
    case "builtin:calendar-planner":
      return calendarPlannerCapability(manifest);
    case "builtin:markets":
      return marketsCapability(manifest);
    case "builtin:web-research":
      return webResearchCapability(manifest, opts.webSearch);
    default:
      return null;
  }
}

export class CapabilityRegistry {
  private manifests: { at: number; byId: Map<string, CapabilityManifest> } | null = null;
  private instances = new Map<string, { url: string; cap: Capability }>();

  constructor(
    private readonly source: RegistrySource,
    private readonly log: Logger,
    private readonly opts: CapabilityRegistryOptions,
  ) {}

  private async manifestMap(): Promise<Map<string, CapabilityManifest>> {
    if (this.manifests && Date.now() - this.manifests.at < MANIFEST_TTL_MS) return this.manifests.byId;
    try {
      const list = await this.source.capabilities();
      this.manifests = { at: Date.now(), byId: new Map(list.map((m) => [m.id, m])) };
    } catch (err) {
      this.log.warn("could not load capability manifests", { error: String((err as Error)?.message ?? err) });
      if (!this.manifests) return new Map();
    }
    return this.manifests!.byId;
  }

  /** Instances for the given ids (unknown ids are skipped with a warning). */
  async resolve(ids: string[]): Promise<Capability[]> {
    const unique = [...new Set(ids)];
    if (!unique.length) return [];
    const manifests = await this.manifestMap();
    const out: Capability[] = [];
    for (const id of unique) {
      const manifest = manifests.get(id);
      if (!manifest) {
        this.log.warn("unknown capability", { capability: id });
        continue;
      }
      const cached = this.instances.get(id);
      if (cached && cached.url === manifest.mcpUrl) {
        out.push(cached.cap);
        continue;
      }
      await cached?.cap.close?.();
      const cap = createBuiltin(manifest, this.opts) ?? (manifest.mcpUrl.startsWith("builtin:") ? null : new McpCapability(manifest, this.log));
      if (!cap) {
        this.log.warn("unsupported builtin capability", { capability: id, mcpUrl: manifest.mcpUrl });
        continue;
      }
      this.instances.set(id, { url: manifest.mcpUrl, cap });
      out.push(cap);
    }
    return out;
  }

  async get(id: string): Promise<Capability | null> {
    return (await this.resolve([id]))[0] ?? null;
  }

  async closeAll(): Promise<void> {
    await Promise.all([...this.instances.values()].map((i) => i.cap.close?.()));
    this.instances.clear();
  }
}
