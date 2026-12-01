// The Web4 API's internal endpoints (Bearer GATEWAY_SHARED_SECRET).
import { z } from "zod";
import { AgentLoginResult, InternalAgent, InternalCapability, type CapabilityManifest } from "@w4/events";
import type { Logger } from "@w4/agent-sdk";
import type { RegistrySource } from "./types.js";

export class ApiRegistry implements RegistrySource {
  readonly kind = "api" as const;

  constructor(
    private readonly apiUrl: string,
    private readonly secret: string,
    private readonly log: Logger,
  ) {}

  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    const res = await fetch(`${this.apiUrl.replace(/\/$/, "")}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${this.secret}`, "content-type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw Object.assign(new Error(`API ${init.method ?? "GET"} ${path} → ${res.status}`), { status: res.status });
    return res.json();
  }

  async agents(): Promise<InternalAgent[]> {
    const raw = await this.request("/internal/agents?runtime=hosted,webhook");
    const list = Array.isArray(raw) ? raw : ((raw as { agents?: unknown[] }).agents ?? []);
    const out: InternalAgent[] = [];
    for (const item of list) {
      const parsed = InternalAgent.safeParse(item);
      if (parsed.success) out.push(parsed.data);
      else this.log.warn("skipping invalid agent record from API", { id: (item as { id?: string })?.id, issues: parsed.error.issues.length });
    }
    return out;
  }

  async capabilities(): Promise<CapabilityManifest[]> {
    const raw = await this.request("/internal/capabilities");
    return z.array(InternalCapability).parse(Array.isArray(raw) ? raw : ((raw as { capabilities?: unknown[] }).capabilities ?? []));
  }

  async login(agentId: string) {
    return AgentLoginResult.parse(await this.request(`/internal/agents/${encodeURIComponent(agentId)}/login`, { method: "POST", body: "{}" }));
  }
}
