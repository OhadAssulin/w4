import { Receipt } from "lucide-react";
import { memo } from "react";
import type { Mandate, Spend } from "@w4/events";
import { formatCents } from "@/core/format";
import { useTheme } from "@/core/theme";
import type { MandateItem, SpendItem, SystemItem } from "@/core/types";
import { BudgetMeter } from "./BudgetMeter";

export const SpendRow = memo(function SpendRow({ item }: { item: SpendItem }) {
  const s = item.spend;
  return (
    <div className="mt-3 flex items-center gap-2.5 pr-[16px] text-[13px] text-muted">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lavender-tile text-accent-icon">
        <Receipt size={13} />
      </span>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium text-ink-2">{item.senderName}</span> spent{" "}
        <span className="font-medium text-ink-2">{formatCents(s.amount.amount, s.amount.currency)}</span> · {s.description}
        {s.merchant ? ` · ${s.merchant}` : ""}
      </span>
      {s.status === "simulated" && (
        <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] text-warn-ink" title="No money moved. Real payments arrive soon.">
          Simulated — payments arrive soon
        </span>
      )}
    </div>
  );
});

export function MandateRow({ item, mandates, spends }: { item: MandateItem; mandates: Mandate[]; spends: Spend[] }) {
  const mandate = mandates.find((m) => m.mandateId === item.mandateId);
  if (!mandate) return null;
  return (
    <div className="mt-[18px] pr-[16px]">
      <div className="mb-2 flex items-center gap-2 text-[12px] text-muted">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${mandate.status === "active" ? "bg-success-soft text-success" : "bg-lavender text-accent"}`}>
          {mandate.status === "active" ? "Mandate active" : mandate.status === "proposed" ? "Mandate proposed" : `Mandate ${mandate.status}`}
        </span>
        {mandate.perPurchaseLimit && <span>Up to {formatCents(mandate.perPurchaseLimit.amount)} per purchase</span>}
      </div>
      <BudgetMeter mandate={mandate} spends={spends} />
      {mandate.rules.length > 0 && (
        <ul className="mt-2 space-y-1 pl-1 text-[13px] text-muted">
          {mandate.rules.map((r) => (
            <li key={r}>· {r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SystemLine({ item }: { item: SystemItem }) {
  return <p className="mt-[18px] text-center text-[13px] text-muted">{item.text}</p>;
}

export function DaySeparator({ label }: { label: string }) {
  const { modern } = useTheme();
  if (modern) return <p className="mt-7 mb-3 text-center text-[12px] font-medium tracking-[0.16em] text-muted uppercase first:mt-5">{label}</p>;
  return <p className="mt-6 mb-1 text-center text-[13px] text-muted first:mt-2">{label}</p>;
}
