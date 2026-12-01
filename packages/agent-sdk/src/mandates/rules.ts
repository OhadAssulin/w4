// Spending rules (pure). v1 never moves money: every spend is "simulated",
// but the checks are real so agents behave correctly before payments ship.
import { remainingBudget, type Mandate, type Money, type Spend } from "@w4/events";

export function toMoney(value: Money | number, currency = "USD"): Money {
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0) throw new Error("Amounts are integer minor units (cents), e.g. 1299 for $12.99");
    return { amount: value, currency };
  }
  return { amount: value.amount, currency: value.currency ?? currency };
}

export type SpendCheck =
  | { ok: true; remaining: number }
  | { ok: false; code: "no-mandate" | "inactive" | "currency" | "over-budget" | "needs-approval"; message: string; remaining: number };

export function checkSpend(
  mandate: Mandate | undefined,
  spends: Spend[],
  amount: Money,
  opts: { approved?: boolean; now?: number } = {},
): SpendCheck {
  if (!mandate) return { ok: false, code: "no-mandate", message: "There is no mandate for this spend. Propose one and wait for approval.", remaining: 0 };
  const remaining = remainingBudget(mandate, spends, opts.now);
  if (mandate.status !== "active") {
    return { ok: false, code: "inactive", message: `The mandate "${mandate.title}" is ${mandate.status}, not active.`, remaining };
  }
  if (amount.currency !== mandate.limit.currency) {
    return { ok: false, code: "currency", message: `The mandate is in ${mandate.limit.currency}, the spend is in ${amount.currency}.`, remaining };
  }
  if (amount.amount > remaining) {
    return { ok: false, code: "over-budget", message: `Only ${remaining} minor units remain this ${mandate.period}; the spend is ${amount.amount}.`, remaining };
  }
  if (mandate.perPurchaseLimit && amount.amount > mandate.perPurchaseLimit.amount && !opts.approved) {
    return { ok: false, code: "needs-approval", message: "This purchase is above the per-purchase limit and needs the owner's approval first.", remaining };
  }
  return { ok: true, remaining: remaining - amount.amount };
}

export class SpendRejectedError extends Error {
  constructor(readonly check: Extract<SpendCheck, { ok: false }>) {
    super(check.message);
    this.name = "SpendRejectedError";
  }
}
