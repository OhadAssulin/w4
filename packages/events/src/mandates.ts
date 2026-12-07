// Spending mandates and approvals. In v1 these are real data and real
// approvals, but no money moves: spends are recorded as "simulated".
import { z } from "zod";

export const Money = z.object({
  /** Amount in minor units (cents) to avoid floating point. */
  amount: z.number().int().nonnegative(),
  currency: z.string().length(3).default("USD"),
});
export type Money = z.infer<typeof Money>;

export const MandateStatus = z.enum(["proposed", "active", "paused", "revoked", "expired"]);

/** How often a mandate's budget resets. */
export const MandatePeriod = z.enum(["once", "day", "week", "month", "year"]);
export type MandatePeriod = z.infer<typeof MandatePeriod>;

/** What an approval request is for. */
export const ApprovalKind = z.enum(["mandate", "purchase", "capability", "share"]);
export type ApprovalKind = z.infer<typeof ApprovalKind>;

/** w4.mandate state event, state_key = mandate id. */
export const Mandate = z.object({
  mandateId: z.string(),
  /** Agent allowed to spend. */
  agent: z.string(),
  /** Person whose budget it is. Only they can approve or change it. */
  owner: z.string(),
  title: z.string(),
  limit: Money,
  period: MandatePeriod.default("month"),
  /** Plain-language rules the agent must follow, e.g. "No new subscriptions". */
  rules: z.array(z.string()).default([]),
  /** Per-purchase ceiling; above it the agent must ask every time. */
  perPurchaseLimit: Money.optional(),
  status: MandateStatus.default("proposed"),
  /** Event id of the owner's approval that activated it. */
  approvedBy: z.string().optional(),
  createdAt: z.number(),
});
export type Mandate = z.infer<typeof Mandate>;

/** w4.approval.request: agent → person. */
export const ApprovalRequest = z.object({
  requestId: z.string(),
  agent: z.string(),
  /** Who may answer. Defaults to the mandate owner. */
  approver: z.string(),
  kind: ApprovalKind,
  title: z.string(),
  description: z.string().default(""),
  amount: Money.optional(),
  mandateId: z.string().optional(),
  /** Structured details rendered as a list in the card. */
  details: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
  expiresAt: z.number().optional(),
});
export type ApprovalRequest = z.infer<typeof ApprovalRequest>;

/** w4.approval.response: person → agent. Device-signed by Matrix E2EE. */
export const ApprovalResponse = z.object({
  requestId: z.string(),
  decision: z.enum(["approve", "decline"]),
  note: z.string().optional(),
});
export type ApprovalResponse = z.infer<typeof ApprovalResponse>;

/** w4.spend: agent records a purchase under a mandate. */
export const Spend = z.object({
  spendId: z.string(),
  mandateId: z.string(),
  agent: z.string(),
  amount: Money,
  description: z.string(),
  merchant: z.string().optional(),
  /** v1 never moves money. v2 adds "captured" / "refunded". */
  status: z.enum(["simulated", "pending", "captured", "refunded"]).default("simulated"),
  createdAt: z.number(),
});
export type Spend = z.infer<typeof Spend>;

/** Remaining budget for a mandate given its spends in the current period. */
export function remainingBudget(mandate: Mandate, spends: Spend[], now = Date.now()): number {
  const start = periodStart(mandate.period, mandate.createdAt, now);
  const used = spends
    .filter((s) => s.mandateId === mandate.mandateId && s.createdAt >= start && s.status !== "refunded")
    .reduce((sum, s) => sum + s.amount.amount, 0);
  return Math.max(0, mandate.limit.amount - used);
}

function periodStart(period: Mandate["period"], createdAt: number, now: number): number {
  if (period === "once") return createdAt;
  const d = new Date(now);
  if (period === "day") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (period === "week") return now - ((d.getUTCDay() + 6) % 7) * 86_400_000 - (now % 86_400_000);
  if (period === "month") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  return Date.UTC(d.getUTCFullYear(), 0, 1);
}

export function formatMoney(m: Money): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: m.currency }).format(m.amount / 100);
}
