// How prices and plans read in the store.
import { formatPrice, isPaid, priceLabel, type AgentRecord, type MyInstall } from "@w4/events";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** The pill on cards and the details sheet. */
export function priceTag(agent: Pick<AgentRecord, "pricing">): { label: string; paid: boolean; trial: string | null } {
  const p = agent.pricing;
  const trial = p.type === "subscription" && isPaid(p) && p.trialDays > 0 ? `${p.trialDays}-day free trial` : null;
  return { label: priceLabel(p), paid: isPaid(p), trial };
}

/** The main button for an agent you haven't added yet. */
export function addLabel(agent: Pick<AgentRecord, "pricing">): string {
  const p = agent.pricing;
  if (!isPaid(p)) return "Add — Free";
  if (p.type === "subscription") return p.trialDays > 0 ? "Start free trial" : `Subscribe · ${priceLabel(p)}`;
  if (p.type === "usage") return `Add · ${priceLabel(p)}`;
  return `Buy · ${priceLabel(p)}`;
}

/** One line about your plan: "Free trial until Dec 11, then $8/month". */
export function planLine(install: MyInstall | undefined, agent: Pick<AgentRecord, "pricing" | "ownerId">, me: string | null): string {
  if (agent.ownerId && agent.ownerId === me) return "Yours — free while you build it";
  const plan = install?.plan;
  if (!plan) return agent.pricing.type === "sample" ? "Free sample" : "Free";
  if (install?.status === "trial" && plan.trialEndsAt) return `Free trial until ${day(plan.trialEndsAt)}, then ${plan.label}`;
  if (plan.type === "subscription" && plan.renewsAt) return `${plan.label} · renews ${day(plan.renewsAt)}`;
  if (plan.type === "usage") return `${plan.label} · billed as you go`;
  return `${formatPrice(plan.amount, plan.currency)} · paid ${day(plan.acceptedAt)}`;
}
