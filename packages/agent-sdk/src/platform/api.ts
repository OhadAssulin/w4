// The W4 API as the agent sees it: who added it (with the settings they
// chose for it) and permission to reach out on someone's behalf. Calls are
// authenticated with the agent's own Matrix access token.
import { AgentInstallation, OutreachDecision, Profile, PublishedAbilities, type AgentAbility, type OutreachRequest } from "@w4/events";
import { z } from "zod";
import type { Logger } from "../log.js";

const CACHE_MS = 30_000;

export class PlatformError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "PlatformError";
  }
}

export class PlatformApi {
  private cache = new Map<string, { at: number; value: AgentInstallation | null }>();

  constructor(
    private readonly apiUrl: string,
    private readonly accessToken: () => string | null,
    private readonly log: Logger,
  ) {}

  private async request<T>(method: "GET" | "POST" | "PUT", path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    const token = this.accessToken();
    if (!token) throw new PlatformError("The agent isn't logged in yet.", 0);
    const res = await fetch(`${this.apiUrl.replace(/\/$/, "")}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
      throw new PlatformError(err?.message ?? `W4 API ${method} ${path} → ${res.status}`, res.status, err?.code);
    }
    return schema.parse(json);
  }

  /** Everyone who added this agent, with their settings, plan and permissions. */
  async installations(): Promise<AgentInstallation[]> {
    const list = await this.request("GET", "/agent-api/installs", z.array(AgentInstallation));
    const now = Date.now();
    for (const i of list) this.cache.set(i.userId, { at: now, value: i });
    return list;
  }

  /** One person's install, or null if they haven't added the agent. Cached for 30 s. */
  async installation(userId: string, opts: { fresh?: boolean } = {}): Promise<AgentInstallation | null> {
    const hit = this.cache.get(userId);
    if (!opts.fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    try {
      const value = await this.request("GET", `/agent-api/installs/${encodeURIComponent(userId)}`, AgentInstallation);
      this.cache.set(userId, { at: Date.now(), value });
      return value;
    } catch (err) {
      if (err instanceof PlatformError && err.status === 404) {
        this.cache.set(userId, { at: Date.now(), value: null });
        return null;
      }
      this.log.warn("couldn't load an installation", { userId, error: String((err as Error).message) });
      throw err;
    }
  }

  /** People in the W4 directory matching a name or handle (only those who are discoverable). */
  searchPeople(query: string): Promise<Profile[]> {
    return this.request("GET", `/users/search?q=${encodeURIComponent(query.slice(0, 60))}`, z.array(Profile));
  }

  /** The abilities in this agent's Agent Store listing. */
  abilities(): Promise<PublishedAbilities> {
    return this.request("GET", "/agent-api/abilities", PublishedAbilities);
  }

  /** Puts these abilities in the listing (replacing the list). */
  publishAbilities(abilities: AgentAbility[]): Promise<PublishedAbilities> {
    return this.request("PUT", "/agent-api/abilities", PublishedAbilities, { abilities });
  }

  /** Counts one use of a per-use ability by this person (they accepted its price). */
  recordAbilityUse(name: string, userId: string): Promise<{ uses: number }> {
    return this.request("POST", `/agent-api/abilities/${encodeURIComponent(name)}/uses`, z.object({ uses: z.number() }), { userId });
  }

  /** Asks whether the agent may contact these people/agents/groups for someone. */
  outreach(req: OutreachRequest): Promise<OutreachDecision> {
    return this.request("POST", "/agent-api/outreach", OutreachDecision, req);
  }
}
