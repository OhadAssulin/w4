// Agent Store listing extras: pricing, screenshots and the settings a
// developer asks people for when they add the agent.
import { z } from "zod";

// ---------- Pricing ----------

/**
 * free         – no charge.
 * sample       – free to try (a limited free tier the developer describes).
 * one_time     – a single payment when you add it.
 * subscription – charged every period, optionally after a free trial.
 * usage        – charged per unit of work (a task, a report…).
 */
export const PRICING_TYPES = ["free", "sample", "one_time", "subscription", "usage"] as const;
export const PricingType = z.enum(PRICING_TYPES);
export type PricingType = z.infer<typeof PricingType>;

export const BillingPeriod = z.enum(["month", "year"]);
export type BillingPeriod = z.infer<typeof BillingPeriod>;

export const Pricing = z.object({
  type: PricingType.default("free"),
  /** Display label, e.g. "$4/month" or "Free sample". The API derives it for paid agents. */
  label: z.string().max(40).default("Free"),
  /** Price in minor units (cents). Required for one_time, subscription and usage. */
  amount: z.number().int().min(0).max(1_000_000).optional(),
  /** ISO 4217 code. */
  currency: z.string().regex(/^[A-Z]{3}$/).default("USD"),
  /** Subscriptions: how often it's charged. */
  period: BillingPeriod.optional(),
  /** Usage: what one unit is, e.g. "task" or "report". */
  unit: z.string().max(30).optional(),
  /** Subscriptions: free days before the first charge. */
  trialDays: z.number().int().min(0).max(90).default(0),
});
export type Pricing = z.infer<typeof Pricing>;
export type PricingInput = z.input<typeof Pricing>;

export const FREE_PRICING: Pricing = { type: "free", label: "Free", currency: "USD", trialDays: 0 };

const PAID: ReadonlySet<PricingType> = new Set(["one_time", "subscription", "usage"]);

/** Adding the agent costs money (now, after a trial, or per use). */
export function isPaid(p: Pick<Pricing, "type" | "amount">): boolean {
  return PAID.has(p.type) && (p.amount ?? 0) > 0;
}

/** "$8", "€4.50": minor units → a short price. Whole amounts drop the cents. */
export function formatPrice(amount: number, currency = "USD"): string {
  const major = amount / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${major.toFixed(2)} ${currency}`;
  }
}

/** The canonical store label for a price: "Free", "$12", "$8/month", "$0.50 per task". */
export function priceLabel(p: Pick<Pricing, "type" | "amount" | "currency" | "period" | "unit" | "label">): string {
  if (!isPaid(p)) {
    if (p.type === "sample") return p.label && p.label !== "Free" ? p.label : "Free sample";
    return p.label || "Free";
  }
  const money = formatPrice(p.amount ?? 0, p.currency);
  if (p.type === "subscription") return `${money}/${p.period ?? "month"}`;
  if (p.type === "usage") return `${money} per ${p.unit || "use"}`;
  return money;
}

/** One line for the checkout: "Free for 7 days, then $8/month. Cancel anytime." */
export function priceTerms(p: Pricing): string {
  if (!isPaid(p)) return p.type === "sample" ? "Free to try." : "Free.";
  const label = priceLabel(p);
  if (p.type === "subscription") {
    const trial = p.trialDays > 0 ? `Free for ${p.trialDays} day${p.trialDays === 1 ? "" : "s"}, then ${label}` : `${label}, starting today`;
    return `${trial}. Cancel anytime.`;
  }
  if (p.type === "usage") return `${label}. You only pay for what it does for you.`;
  return `${label} once. Yours to keep.`;
}

// ---------- Screenshots ----------

/** A picture of what the agent makes: a conversation, or an app it built. */
export const Screenshot = z.object({
  /** https:// or mxc:// image URL. */
  url: z.string().min(1).max(500),
  caption: z.string().max(120).default(""),
  kind: z.enum(["conversation", "app"]).default("conversation"),
});
export type Screenshot = z.infer<typeof Screenshot>;

export const MAX_SCREENSHOTS = 8;

// ---------- Profile pictures ----------

/** A profile picture the agent offers. The first is its default face; people can pick another. */
export const AgentPicture = z.object({
  /** https:// or mxc:// square image URL. */
  url: z.string().min(1).max(500),
  label: z.string().max(40).default(""),
});
export type AgentPicture = z.infer<typeof AgentPicture>;

export const MAX_PICTURES = 6;

// ---------- Settings the developer asks for ----------

export const CONFIG_FIELD_TYPES = ["text", "long_text", "number", "boolean", "select", "url", "secret"] as const;
export const ConfigFieldType = z.enum(CONFIG_FIELD_TYPES);
export type ConfigFieldType = z.infer<typeof ConfigFieldType>;

export const ConfigValue = z.union([z.string().max(2000), z.number(), z.boolean()]);
export type ConfigValue = z.infer<typeof ConfigValue>;

/**
 * One setting people fill in when they add the agent ("Home city", "API key").
 * The agent reads the answers through the API (GET /agent-api/installs).
 */
export const ConfigField = z.object({
  /** Stable key the agent reads: lowercase letters, numbers and "_". */
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Use lowercase letters, numbers and _, starting with a letter."),
  label: z.string().min(1).max(60),
  type: ConfigFieldType.default("text"),
  help: z.string().max(200).default(""),
  placeholder: z.string().max(80).default(""),
  required: z.boolean().default(false),
  /** Choices for "select". */
  options: z.array(z.string().min(1).max(60)).max(20).default([]),
  default: ConfigValue.optional(),
  /** Bounds for "number". */
  min: z.number().optional(),
  max: z.number().optional(),
});
export type ConfigField = z.infer<typeof ConfigField>;
export type ConfigFieldInput = z.input<typeof ConfigField>;

export const MAX_CONFIG_FIELDS = 20;

/** Problems with a developer's field list (duplicate keys, a select with no options…). */
export function configFieldsProblem(fields: ConfigField[]): string | null {
  const seen = new Set<string>();
  for (const f of fields) {
    if (seen.has(f.key)) return `Two settings use the key "${f.key}".`;
    seen.add(f.key);
    if (f.type === "select" && f.options.length < 2) return `"${f.label}" needs at least two choices.`;
    if (f.min !== undefined && f.max !== undefined && f.min > f.max) return `"${f.label}": the minimum is above the maximum.`;
    if (f.default !== undefined) {
      const problem = valueProblem(f, f.default);
      if (problem) return `"${f.label}" default: ${problem}`;
    }
    if (f.type === "secret" && f.default !== undefined) return `"${f.label}" is secret, so it can't have a default.`;
  }
  return null;
}

const LIMIT: Partial<Record<ConfigFieldType, number>> = { text: 500, url: 500, secret: 2000, long_text: 2000, select: 60 };

/** Why one value doesn't fit its field, or null when it does. */
export function valueProblem(field: ConfigField, value: ConfigValue): string | null {
  switch (field.type) {
    case "boolean":
      return typeof value === "boolean" ? null : "must be on or off.";
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return "must be a number.";
      if (field.min !== undefined && value < field.min) return `must be at least ${field.min}.`;
      if (field.max !== undefined && value > field.max) return `must be at most ${field.max}.`;
      return null;
    case "select":
      return typeof value === "string" && field.options.includes(value) ? null : `must be one of: ${field.options.join(", ")}.`;
    default: {
      if (typeof value !== "string") return "must be text.";
      if (value.length > (LIMIT[field.type] ?? 500)) return "is too long.";
      if (field.type === "url" && value && !/^https?:\/\/\S+$/i.test(value)) return "must be a full link, like https://example.com.";
      return null;
    }
  }
}

const isEmpty = (v: ConfigValue | undefined) => v === undefined || (typeof v === "string" && v.trim() === "");

export type SettingsCheck =
  | { ok: true; values: Record<string, ConfigValue> }
  | { ok: false; errors: Record<string, string> };

/**
 * Applies a patch (null clears a key) to the current values and checks the
 * result against the fields. Unknown keys are dropped. `secretsSet` lists
 * secret keys that already have a value stored elsewhere (so "required" holds).
 */
export function applySettings(
  fields: ConfigField[],
  current: Record<string, ConfigValue>,
  patch: Record<string, ConfigValue | null>,
  secretsSet: string[] = [],
): SettingsCheck {
  const values: Record<string, ConfigValue> = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const next = f.key in patch ? patch[f.key] : current[f.key];
    const value = typeof next === "string" ? next.trim() : next;
    if (value === null || isEmpty(value ?? undefined)) {
      const storedSecret = f.type === "secret" && !(f.key in patch) && secretsSet.includes(f.key);
      if (f.required && f.type !== "boolean" && !storedSecret) errors[f.key] = `${f.label} is required.`;
      continue;
    }
    const problem = valueProblem(f, value as ConfigValue);
    if (problem) errors[f.key] = `${f.label} ${problem}`;
    else values[f.key] = value as ConfigValue;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values };
}

/** Defaults for a fresh install. */
export function defaultSettings(fields: ConfigField[]): Record<string, ConfigValue> {
  const out: Record<string, ConfigValue> = {};
  for (const f of fields) if (f.default !== undefined && f.type !== "secret") out[f.key] = f.default;
  return out;
}
