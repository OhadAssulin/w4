import type { ReactNode } from "react";
import { BackButton } from "@/components/common/BackButton";
import { useBrand } from "@/core/brand";

/** 68px draggable screen header, matching the conversation header. */
export function ScreenHeader({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <header className="drag flex h-[68px] shrink-0 items-center gap-3 border-b border-line-soft bg-header pr-[30px] pl-[26px] max-[700px]:pr-4 max-[700px]:pl-5">
      <BackButton />
      <span className="shrink-0 text-muted max-[700px]:hidden">{icon}</span>
      <h1 className="min-w-0 flex-1 truncate pl-0.5 text-[17px] font-semibold tracking-[-0.01em] text-ink">{title}</h1>
      {children}
    </header>
  );
}

export function Section({ title, description, children, action }: { title: string; description?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mt-9 first:mt-0">
      <div className="mb-3 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] leading-[19px] text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[12px] border border-line bg-surface ${className}`}>{children}</div>;
}

/** A row inside a Card: label + optional description on the left, control on the right. */
export function Row({ label, description, children, icon }: { label: ReactNode; description?: ReactNode; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex min-h-[60px] items-center gap-4 border-b border-line-soft px-4 py-3 last:border-b-0 max-[700px]:flex-col max-[700px]:items-stretch max-[700px]:gap-2.5">
      {icon && <span className="shrink-0 text-accent-icon">{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium text-ink">{label}</div>
        {description && <div className="mt-0.5 text-[13px] leading-[19px] text-muted">{description}</div>}
      </div>
      {children}
    </div>
  );
}

export function StatusPill({ tone, children }: { tone: "ok" | "warn" | "muted"; children: ReactNode }) {
  const cls = tone === "ok" ? "bg-success-soft text-success" : tone === "warn" ? "bg-warn-soft text-warn-ink" : "bg-line-soft text-muted";
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>;
}

export function OfflineNote() {
  const { name: brand } = useBrand();
  return (
    <p className="mb-6 rounded-[10px] bg-warn-soft px-4 py-3 text-[13px] leading-[19px] text-warn-ink">
      Can't reach {brand} right now. Some settings will be available again once you're back online.
    </p>
  );
}
