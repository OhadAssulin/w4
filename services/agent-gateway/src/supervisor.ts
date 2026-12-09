// Keeps one running SDK agent per hosted/webhook manifest: loads the
// registry every 30s and starts, restarts or stops agents on change.
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { InternalAgent } from "@w4/events";
import { Agent, errorText, type AgentStatus, type Logger } from "@w4/agent-sdk";
import type { RegistrySource } from "./registry/types.js";
import { HostedRuntime, type HostedDeps } from "./runtime/hosted.js";
import { WebhookRuntime } from "./webhook/runtime.js";

interface Running {
  record: InternalAgent;
  hash: string;
  agent: Agent | null;
  error: string | null;
  failures: number;
  retryAt: number;
}

export interface AgentSummary {
  id: string;
  mxid: string;
  name: string;
  runtime: string;
  model?: string;
  status: AgentStatus | null;
  error: string | null;
}

/** Pure: stable hash of everything that requires a restart when it changes. */
export function manifestHash(a: InternalAgent): string {
  const rest: Partial<InternalAgent> = { ...a };
  delete rest.installs;
  delete rest.createdAt;
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex").slice(0, 16);
}

export class Supervisor {
  private agents = new Map<string, Running>();
  private timer: NodeJS.Timeout | null = null;
  private refreshing = false;
  lastRefreshAt: number | null = null;
  lastRefreshError: string | null = null;

  constructor(
    private readonly source: RegistrySource,
    private readonly opts: { storeDir: string; refreshMs: number; only: string[] | null; hosted: HostedDeps; log: Logger },
  ) {}

  async start(): Promise<void> {
    await this.refresh();
    this.timer = setInterval(() => void this.refresh(), this.opts.refreshMs);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await Promise.all([...this.agents.values()].map((r) => r.agent?.stop()));
    this.agents.clear();
  }

  async refresh(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      const list = (await this.source.agents()).filter((a) => !this.opts.only || this.opts.only.includes(a.id));
      this.lastRefreshAt = Date.now();
      this.lastRefreshError = null;
      const wanted = new Map(list.filter((a) => a.runtime.type === "hosted" || a.runtime.type === "webhook").map((a) => [a.id, a]));
      for (const [id, r] of this.agents) {
        if (!wanted.has(id)) {
          this.opts.log.info("agent removed from registry, stopping", { agent: id });
          await r.agent?.stop();
          this.agents.delete(id);
        }
      }
      for (const record of wanted.values()) await this.ensure(record);
    } catch (err) {
      this.lastRefreshError = errorText(err);
      this.opts.log.warn("registry refresh failed", { error: this.lastRefreshError, source: this.source.kind });
    } finally {
      this.refreshing = false;
    }
  }

  private async ensure(record: InternalAgent): Promise<void> {
    const hash = manifestHash(record);
    const cur = this.agents.get(record.id);
    if (cur && cur.hash === hash && (cur.agent || Date.now() < cur.retryAt)) return;
    if (cur?.agent) {
      this.opts.log.info("agent manifest changed, restarting", { agent: record.id });
      await cur.agent.stop();
    }
    const entry: Running = { record, hash, agent: null, error: null, failures: cur?.hash === hash ? cur.failures : 0, retryAt: 0 };
    this.agents.set(record.id, entry);
    try {
      entry.agent = await this.launch(record);
      entry.failures = 0;
    } catch (err) {
      entry.failures++;
      entry.error = errorText(err);
      entry.retryAt = Date.now() + Math.min(10 * 60_000, 15_000 * 2 ** (entry.failures - 1));
      this.opts.log.error("agent failed to start", { agent: record.id, error: entry.error, retryInS: Math.round((entry.retryAt - Date.now()) / 1000) });
    }
  }

  private async launch(record: InternalAgent): Promise<Agent> {
    const log = this.opts.log.child({ agent: record.id });
    const avatar = /^(https:|mxc:)/.test(record.avatar) ? record.avatar : undefined;
    const ownerId = record.ownerId;
    const agent = new Agent({
      getLoginToken: () => this.source.login(record.id),
      storageDir: join(this.opts.storeDir, record.id),
      name: record.name,
      avatar,
      tagline: record.tagline,
      starterPrompts: record.starterPrompts,
      logger: log,
      deviceName: `${record.name} (W4 gateway)`,
      // Its abilities come from the listing; nothing to publish back.
      publishAbilities: false,
      acceptInvite: ({ inviter }) => record.visibility === "public" || (!!ownerId && inviter === ownerId),
    });
    await agent.login();
    if (record.runtime.type === "hosted") new HostedRuntime(record, { ...this.opts.hosted, log }).attach(agent);
    else new WebhookRuntime(record, log).attach(agent);
    await agent.start();
    return agent;
  }

  summaries(): AgentSummary[] {
    return [...this.agents.values()].map((r) => ({
      id: r.record.id,
      mxid: r.record.mxid,
      name: r.record.name,
      runtime: r.record.runtime.type,
      ...(r.record.runtime.type === "hosted" ? { model: r.record.runtime.model ?? this.opts.hosted.defaultModel } : {}),
      status: r.agent?.status() ?? null,
      error: r.error,
    }));
  }
}
