import type { ReactNode } from "react";

/** A titled card on an agent's page in My agents. */
export function Panel({ title, hint, icon, action, children }: { title: string; hint?: ReactNode; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[12px] border border-lavender-line bg-surface p-5">
      <div className="mb-4 flex items-start gap-2.5">
        {icon && <span className="mt-0.5 text-accent-icon">{icon}</span>}
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          {hint && <p className="mt-0.5 text-[13px] leading-[19px] text-muted">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One radio option with a hint, in a vertical list. */
export function RadioRow<T extends string>({ name, value, current, label, hint, onChange }: { name: string; value: T; current: T; label: string; hint?: string; onChange: (v: T) => void }) {
  const on = value === current;
  return (
    <label className={`flex cursor-default items-start gap-2.5 rounded-[9px] border px-3 py-2.5 transition-colors ${on ? "border-lavender-card-line bg-lavender-card" : "border-line hover:border-lavender-card-line"}`}>
      <input type="radio" name={name} checked={on} onChange={() => onChange(value)} className="mt-[3px] h-4 w-4 accent-[var(--w4-accent)]" />
      <span>
        <span className={`block text-[14px] ${on ? "font-medium text-accent-strong" : "text-ink"}`}>{label}</span>
        {hint && <span className="block text-[12px] leading-[17px] text-muted">{hint}</span>}
      </span>
    </label>
  );
}
