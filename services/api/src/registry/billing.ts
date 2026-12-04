// Paying for agents. Every paid install goes through a BillingProvider; until
// real payments ship it's the simulated one (no money moves), so the whole
// flow (price shown → accepted → trial/active → canceled) is already real.
import { isPaid, priceLabel, type InstallPlan, type InstallRequest, type InstallStatus, type Pricing } from "@w4/events";
import { ApiError } from "../http/errors.js";
import { randomToken } from "../lib/crypto.js";

export interface PurchaseInput {
  accountId: string;
  agentId: string;
  pricing: Pricing;
}

export interface Purchase {
  status: InstallStatus;
  plan: InstallPlan;
}

export interface BillingProvider {
  readonly name: string;
  /** Starts a one-time charge, a subscription (maybe after a trial) or metered billing. */
  purchase(input: PurchaseInput): Promise<Purchase>;
  /** Stops future charges. */
  cancel(plan: InstallPlan): Promise<void>;
}

const DAY_MS = 86_400_000;

function addPeriod(from: Date, period: "month" | "year"): Date {
  const d = new Date(from);
  if (period === "year") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

/** No money moves; the plan is recorded exactly as a real provider would. */
export function simulatedBilling(now: () => Date = () => new Date()): BillingProvider {
  return {
    name: "simulated",
    async purchase({ pricing }) {
      const at = now();
      const trial = pricing.type === "subscription" && pricing.trialDays > 0;
      const trialEndsAt = trial ? new Date(at.getTime() + pricing.trialDays * DAY_MS) : null;
      const renewsAt = pricing.type === "subscription" ? addPeriod(trialEndsAt ?? at, pricing.period ?? "month") : null;
      return {
        status: trial ? "trial" : "active",
        plan: {
          type: pricing.type,
          amount: pricing.amount ?? 0,
          currency: pricing.currency,
          ...(pricing.period ? { period: pricing.period } : {}),
          ...(pricing.unit ? { unit: pricing.unit } : {}),
          label: priceLabel(pricing),
          provider: "simulated",
          reference: `sim_${randomToken(12)}`,
          acceptedAt: at.toISOString(),
          trialEndsAt: trialEndsAt?.toISOString() ?? null,
          renewsAt: renewsAt?.toISOString() ?? null,
        },
      };
    },
    async cancel() {
      // Nothing to stop: nothing was ever charged.
    },
  };
}

/** 402 with the current price, so the client can show it and ask again. */
export const paymentRequired = (pricing: Pricing) =>
  new ApiError(402, "payment_required", `This agent costs ${priceLabel(pricing)}. Confirm the price to add it.`);

/**
 * Paid agents need the person to accept the exact price they were shown
 * (so a price change between "Details" and "Subscribe" can't surprise them).
 */
export function checkAcceptedPrice(pricing: Pricing, req: InstallRequest): void {
  if (!isPaid(pricing)) return;
  const a = req.accept;
  const period = pricing.type === "subscription" ? (pricing.period ?? "month") : undefined;
  const same = a && a.amount === pricing.amount && a.currency === pricing.currency && (period === undefined || a.period === period);
  if (!same) throw paymentRequired(pricing);
}
