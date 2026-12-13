// App AI on a device: the switch, the connections, the model, the preferences, and running tasks. The
// desktop's main process (service.ts: net.fetch, safeStorage, Claude Code's settings) and the phone bridge
// (the web view's fetch, the Keychain/Keystore) each wrap it. No Electron here.

import {
  AiError, featureOf, runTask, TaskSchema, type AiConnection, type AiEvent, type AiFeature, type AiTask, type Fetch, type ModelChoice, type Vendor,
} from "@w4/ai";
import type { AiPrefs, AiSource, AiState, DeviceSetup, SetKeyResult } from "../../shared/ai";
import { probeKey, probeProxy, type ProbeResult } from "./probe";
import { accountKeys, keyConnection, parseStored, toState, type StateContext, type StoredAi, type StoredKey } from "./state";
import { brandName } from "../brand";

export interface AiStorage {
  load(): Promise<unknown>;
  save(data: StoredAi): Promise<void>;
}

/** This device's setup (desktop): found by reading local files; its token re-read at every use. */
export interface DeviceAccess {
  detect(): DeviceSetup | null;
  connection(): AiConnection | null;
}

export interface AiCoreOptions {
  storage: AiStorage;
  fetch: Fetch;
  /** The signed-in account (user id), or null. API keys are kept per account. */
  account(): Promise<string | null>;
  device?: DeviceAccess;
  /** A web view (phones). */
  browser?: boolean;
  /** Dev and harness runs only: every API at this base URL (the fake model server). */
  baseOverride?: string | null;
  onChange(state: AiState): void;
  onEvent(event: AiEvent): void;
}

export class AiCore {
  private setup: DeviceSetup | null = null;
  private account: string | null = null;
  private readonly runs = new Map<string, AbortController>();

  private constructor(private data: StoredAi, private readonly opts: AiCoreOptions) {}

  static async open(opts: AiCoreOptions): Promise<AiCore> {
    const raw = await opts.storage.load().catch(() => null);
    const core = new AiCore(parseStored(raw, Boolean(opts.device)), opts);
    core.setup = opts.device?.detect() ?? null;
    core.account = await opts.account().catch(() => null);
    return core;
  }

  private ctx(): StateContext {
    return { deviceSupported: Boolean(this.opts.device), setup: this.setup, account: this.account, baseOverride: this.opts.baseOverride ?? null };
  }

  state(): AiState {
    return toState(this.data, this.ctx());
  }

  /** The gate every entry point checks: App AI on, a working source, a model, and the feature's switch. */
  can(feature: AiFeature): boolean {
    const s = this.state();
    return s.ready && s.prefs.features[feature];
  }

  /** Re-read whose keys apply (someone may have signed in or out since). */
  async refresh(): Promise<AiState> {
    this.account = await this.opts.account().catch(() => null);
    return this.state();
  }

  private async commit(): Promise<AiState> {
    await this.opts.storage.save(this.data).catch((err: Error) => console.warn("[ai] couldn't save:", err.message));
    const state = this.state();
    this.opts.onChange(state);
    return state;
  }

  async setEnabled(on: boolean): Promise<AiState> {
    this.data.enabled = on;
    if (!on) this.cancelAll();
    // Turned on with the device setup found but never tested: test it now.
    if (on && this.data.source === "device" && this.setup && this.data.device.health.state === "untested") return this.test();
    return this.commit();
  }

  async detect(): Promise<AiState> {
    this.setup = this.opts.device?.detect() ?? null;
    return this.commit();
  }

  private applyProbe(target: { health: StoredAi["device"]["health"]; catalog: StoredAi["device"]["catalog"] }, result: ProbeResult): void {
    if (result.ok) {
      target.catalog = result.catalog;
      target.health = { state: "works", models: result.catalog.length, at: Date.now() };
    } else {
      target.health = { state: result.rejected ? "rejected" : "failed", message: result.message };
    }
  }

  /** Test the source: the device setup, or every saved key. */
  async test(): Promise<AiState> {
    await this.refresh();
    if (this.data.source === "device") {
      this.setup = this.opts.device?.detect() ?? null;
      const conn = this.setup?.kind === "litellm" ? this.deviceConnection() : null;
      if (conn) this.applyProbe(this.data.device, await probeProxy(conn, this.opts.fetch));
      else this.data.device = { health: { state: "untested" }, catalog: [] };
    } else {
      for (const [vendor, k] of Object.entries(accountKeys(this.data, this.account)) as [Vendor, StoredKey][]) {
        this.applyProbe(k, await probeKey(vendor, keyConnection(vendor, k.key, this.opts.baseOverride ?? null), this.opts.fetch, this.opts.browser));
      }
    }
    return this.commit();
  }

  private deviceConnection(): AiConnection | null {
    const conn = this.opts.device?.connection() ?? null;
    return conn && this.opts.baseOverride ? { ...conn, baseUrl: this.opts.baseOverride } : conn;
  }

  async setSource(source: AiSource): Promise<AiState> {
    this.data.source = this.opts.device ? source : "keys";
    return this.commit();
  }

  async setKey(vendor: Vendor, key: string): Promise<SetKeyResult> {
    await this.refresh();
    const account = this.account;
    if (!account) return { ok: false, error: "Sign in to save a key." };
    const trimmed = key.trim();
    const result = await probeKey(vendor, keyConnection(vendor, trimmed, this.opts.baseOverride ?? null), this.opts.fetch, this.opts.browser);
    if (!result.ok) return { ok: false, error: result.message };
    if (result.catalog.length === 0) return { ok: false, error: `That key works, but it has no ${vendor === "gpt" ? "GPT" : "Claude"} models ${brandName()} can use.` };
    const keys = (this.data.keys[account] ??= {});
    keys[vendor] = { key: trimmed, savedAt: Date.now(), from: null, health: { state: "works", models: result.catalog.length, at: Date.now() }, catalog: result.catalog };
    this.data.source = "keys";
    return { ok: true, state: await this.commit() };
  }

  async removeKey(vendor: Vendor): Promise<AiState> {
    await this.refresh();
    if (this.account) delete this.data.keys[this.account]?.[vendor];
    return this.commit();
  }

  async setModel(choice: ModelChoice): Promise<AiState> {
    this.data.choice = choice;
    return this.commit();
  }

  async setPrefs(patch: Partial<AiPrefs>): Promise<AiState> {
    this.data.prefs = { ...this.data.prefs, ...patch, features: { ...this.data.prefs.features, ...patch.features } };
    return this.commit();
  }

  async noteSeen(host: string): Promise<AiState> {
    if (!this.data.noted.includes(host)) this.data.noted = [...this.data.noted, host].slice(-20);
    return this.commit();
  }

  /** The connection a model runs on, with the token or key read now. */
  private connectionFor(vendor: Vendor): AiConnection | null {
    if (this.data.source === "device") return this.deviceConnection();
    const k = accountKeys(this.data, this.account)[vendor];
    return k ? keyConnection(vendor, k.key, this.opts.baseOverride ?? null) : null;
  }

  /** The source rejected its credentials mid-use: mark it, so the gate closes and Settings says why. */
  private async rejected(vendor: Vendor, message: string): Promise<void> {
    const health = { state: "rejected" as const, message };
    if (this.data.source === "device") this.data.device.health = health;
    else {
      const k = accountKeys(this.data, this.account)[vendor];
      if (k) k.health = health;
    }
    await this.commit();
  }

  run(id: string, raw: AiTask): void {
    const emit = (e: AiEvent) => this.opts.onEvent(e);
    const parsed = TaskSchema.safeParse(raw);
    if (!parsed.success) return emit({ id, type: "error", code: "bad-output", message: "That request isn't valid." });
    const task = parsed.data;
    const state = this.state();
    if (!state.enabled || !state.prefs.features[featureOf(task)]) return emit({ id, type: "error", code: "off", message: "App AI is off." });
    const model = state.model;
    const conn = model && state.ready ? this.connectionFor(model.vendor) : null;
    if (!model || !conn) return emit({ id, type: "error", code: "no-model", message: "No model is set up." });
    this.runs.get(id)?.abort();
    const ctrl = new AbortController();
    this.runs.set(id, ctrl);
    const ctx = {
      conn, model, fetch: this.opts.fetch, signal: ctrl.signal, browser: this.opts.browser,
      onDelta: (text: string) => emit({ id, type: "delta", text }),
      onProgress: (done: number, of: number) => emit({ id, type: "progress", done, of }),
    };
    void runTask(task, ctx)
      .then((result) => {
        if (ctrl.signal.aborted) return;
        emit(result.type === "text" ? { id, type: "text", text: result.text } : { id, type: "json", value: result.value });
        emit({ id, type: "done" });
      })
      .catch(async (err: unknown) => {
        const e = err instanceof AiError ? err : new AiError("network", "Something went wrong");
        if (e.code === "auth") await this.rejected(model.vendor, e.message);
        emit({ id, type: "error", code: ctrl.signal.aborted ? "aborted" : e.code, message: e.message });
      })
      .finally(() => {
        if (this.runs.get(id) === ctrl) this.runs.delete(id);
      });
  }

  cancel(id: string): void {
    this.runs.get(id)?.abort();
    this.runs.delete(id);
  }

  private cancelAll(): void {
    for (const ctrl of this.runs.values()) ctrl.abort();
    this.runs.clear();
  }
}
