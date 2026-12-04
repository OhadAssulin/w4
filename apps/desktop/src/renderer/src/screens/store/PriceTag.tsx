import type { AgentRecord } from "@w4/events";
import { priceTag } from "./pricing";

/** "Free", "$8/month" (+ trial), shown on cards and the details sheet. */
export function PriceTag({ agent, size = "md" }: { agent: Pick<AgentRecord, "pricing">; size?: "sm" | "md" }) {
  const t = priceTag(agent);
  const pill = size === "sm" ? "px-2 py-0.5 text-[12px]" : "px-2.5 py-1 text-[13px]";
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`rounded-full font-semibold ${pill} ${t.paid ? "bg-warn-soft text-warn-ink" : "bg-lavender text-accent-icon"}`}>{t.label}</span>
      {t.trial && <span className="text-[12px] text-muted">{t.trial}</span>}
    </span>
  );
}
