// What App AI keeps on a device (the record the store encrypts) and how it becomes the UI's AiState.
// No Electron here: the phone bridge uses it too.

import { z } from "zod";
import {
  AI_FEATURES, defaultChoice, familyName, resolveChoice, type AiConnection, type AiFeature, type CatalogModel, type ModelChoice, type Vendor,
} from "@w4/ai";
import type { AiKeyInfo, AiPrefs, AiSource, AiState, ConnectionHealth, DeviceSetup } from "../../shared/ai";

const Health = z.discriminatedUnion("state", [
  z.object({ state: z.literal("untested") }),
  z.object({ state: z.literal("works"), models: z.number(), at: z.number() }),
  z.object({ state: z.literal("rejected"), message: z.string() }),
  z.object({ state: z.literal("failed"), message: z.string() }),
]);

const Model = z.object({
  vendor: z.enum(["gpt", "claude"]),
  family: z.enum(["sol", "astra", "luna", "terra", "opus", "sonnet", "haiku", "fable"]),
  version: z.string(),
  id: z.string(),
  window: z.number().nullable(),
});

export const ChoiceSchema = z.object({ vendor: Model.shape.vendor, family: Model.shape.family, version: z.string().max(16) });

const StoredKey = z.object({
  key: z.string().min(1).max(500),
  savedAt: z.number(),
  from: z.string().nullable(),
  health: Health,
  catalog: z.array(Model),
});
export type StoredKey = z.infer<typeof StoredKey>;

export const PrefsSchema = z.object({
  features: z.record(z.enum(AI_FEATURES), z.boolean()),
  catchUpAt: z.union([z.literal(30), z.literal(50), z.literal(100)]),
  language: z.string().min(2).max(35).nullable(),
  alsoRead: z.array(z.string().min(2).max(35)).max(10),
});

export const StoredAiSchema = z.object({
  v: z.literal(1),
  enabled: z.boolean(),
  source: z.enum(["device", "keys"]),
  choice: ChoiceSchema.nullable(),
  prefs: PrefsSchema,
  noted: z.array(z.string()).max(20),
  device: z.object({ health: Health, catalog: z.array(Model) }),
  /** API keys per account (user id), so another person signing in here doesn't get them. */
  keys: z.record(z.string(), z.object({ gpt: StoredKey.optional(), claude: StoredKey.optional() })),
});
export type StoredAi = z.infer<typeof StoredAiSchema>;

export const DEFAULT_PREFS: AiPrefs = {
  features: Object.fromEntries(AI_FEATURES.map((f) => [f, true])) as Record<AiFeature, boolean>,
  catchUpAt: 30,
  language: null,
  alsoRead: [],
};

export function emptyStored(deviceSupported: boolean): StoredAi {
  return {
    v: 1,
    enabled: false,
    source: deviceSupported ? "device" : "keys",
    choice: null,
    prefs: DEFAULT_PREFS,
    noted: [],
    device: { health: { state: "untested" }, catalog: [] },
    keys: {},
  };
}

/** A stored record, or a fresh one when it's missing or doesn't parse. */
export function parseStored(raw: unknown, deviceSupported: boolean): StoredAi {
  const parsed = StoredAiSchema.safeParse(raw);
  if (!parsed.success) return emptyStored(deviceSupported);
  const data = parsed.data;
  // Feature switches added later start on.
  data.prefs = { ...DEFAULT_PREFS, ...data.prefs, features: { ...DEFAULT_PREFS.features, ...data.prefs.features } };
  if (!deviceSupported) data.source = "keys";
  return data;
}

export const API_BASES: Record<Vendor, string> = { gpt: "https://api.openai.com", claude: "https://api.anthropic.com" };

/** What the state needs besides the record: the device setup on disk, whose keys these are, the API override. */
export interface StateContext {
  deviceSupported: boolean;
  setup: DeviceSetup | null;
  account: string | null;
  baseOverride: string | null;
}

export function accountKeys(data: StoredAi, account: string | null): Partial<Record<Vendor, StoredKey>> {
  return account ? (data.keys[account] ?? {}) : {};
}

/** The models the source serves. Keys: each key's vendor (OpenAI → GPT, Anthropic → Claude). */
export function sourceCatalog(data: StoredAi, ctx: StateContext): CatalogModel[] {
  if (data.source === "device") return ctx.setup?.kind === "litellm" ? data.device.catalog : [];
  const keys = accountKeys(data, ctx.account);
  return [...(keys.claude?.catalog ?? []), ...(keys.gpt?.catalog ?? [])];
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function sourceHealth(data: StoredAi, ctx: StateContext, model: CatalogModel | null): ConnectionHealth {
  if (data.source === "device") return data.device.health;
  const key = model ? accountKeys(data, ctx.account)[model.vendor] : undefined;
  return key?.health ?? { state: "untested" };
}

/** The choice to use: yours when the source serves its family, otherwise the source's default. */
export function effectiveModel(data: StoredAi, catalog: CatalogModel[]): { choice: ModelChoice | null; model: CatalogModel | null; notice: string | null } {
  const mine = data.choice ? resolveChoice(catalog, data.choice) : null;
  if (mine && data.choice) {
    const notice = mine.fallback ? `${familyName(data.choice.family)} ${data.choice.version} isn't available any more. Using ${mine.model.version}.` : null;
    return { choice: data.choice, model: mine.model, notice };
  }
  const fallback = defaultChoice(catalog);
  return { choice: fallback, model: fallback ? (resolveChoice(catalog, fallback)?.model ?? null) : null, notice: null };
}

function keyInfo(vendor: Vendor, k: StoredKey): AiKeyInfo {
  return { vendor, last4: k.key.slice(-4), health: k.health, from: k.from };
}

export function toState(data: StoredAi, ctx: StateContext): AiState {
  const catalog = sourceCatalog(data, ctx);
  const { choice, model, notice } = effectiveModel(data, catalog);
  const keys = accountKeys(data, ctx.account);
  const health = sourceHealth(data, ctx, model);
  const base = ctx.baseOverride;
  const host = data.source === "device" ? (ctx.setup?.host ?? null) : model ? hostOf(base ?? API_BASES[model.vendor]) : null;
  return {
    enabled: data.enabled,
    deviceSupported: ctx.deviceSupported,
    device: { setup: ctx.setup, health: data.device.health },
    keys: Object.fromEntries((Object.entries(keys) as [Vendor, StoredKey][]).map(([v, k]) => [v, keyInfo(v, k)])),
    source: data.source as AiSource,
    catalog,
    choice,
    model,
    notice,
    prefs: data.prefs,
    noted: data.noted,
    host,
    ready: data.enabled && model !== null && health.state === "works",
  };
}

/** The connection for an API key (the override points every API at the fake server in harness runs). */
export function keyConnection(vendor: Vendor, key: string, baseOverride: string | null): AiConnection {
  return { kind: vendor === "gpt" ? "openai" : "anthropic", baseUrl: baseOverride ?? API_BASES[vendor], key };
}
