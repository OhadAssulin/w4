import type { Mandate, Spend } from "@w4/events";
import { formatCents } from "@/core/format";
import { budgetFor } from "@/core/timeline-model";

const PERIOD_LABEL: Record<Mandate["period"], string> = {
  once: "One-time budget",
  day: "Daily budget",
  week: "Weekly budget",
  month: "Monthly budget",
  year: "Yearly budget",
};

/** "$12.80 remaining · $7.20 of $20" */
export function BudgetMeter({ mandate, spends, compact }: { mandate: Mandate; spends: Spend[]; compact?: boolean }) {
  const b = budgetFor(mandate, spends);
  return (
    <div className={`rounded-[10px] border border-lavender-line bg-lavender-card ${compact ? "px-3.5 py-3" : "px-[17px] py-[13px]"}`}>
      <div className="flex items-center gap-5">
        <div className="shrink-0">
          <p className="text-[14px] leading-[20px] text-ink-2">{mandate.title || PERIOD_LABEL[mandate.period]}</p>
          <p className="mt-0.5">
            <span className="text-[19px] font-semibold text-accent-strong">{formatCents(b.remaining, b.currency)}</span>{" "}
            <span className="text-[11px] text-muted">remaining</span>
          </p>
        </div>
        <div className="h-[3px] min-w-[60px] flex-1 rounded-full bg-lavender-tile" role="meter" aria-valuemin={0} aria-valuemax={b.limit} aria-valuenow={b.used} aria-label="Budget used">
          <div className="h-full rounded-full bg-accent-bar transition-[width] duration-500" style={{ width: `${Math.round(b.fraction * 100)}%` }} />
        </div>
        <p className="shrink-0 text-[13px] text-muted">
          {formatCents(b.used, b.currency)} of {formatCents(b.limit, b.currency)}
        </p>
      </div>
    </div>
  );
}
