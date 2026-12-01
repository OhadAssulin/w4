import type { InputHTMLAttributes, ReactNode } from "react";

export function TextField({
  label,
  hint,
  error,
  prefix,
  suffix,
  className = "",
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "prefix"> & { label?: string; hint?: ReactNode; error?: string | null; prefix?: ReactNode; suffix?: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</span>}
      <span
        className={`flex h-11 items-center gap-2 rounded-[9px] border bg-surface px-3 transition-shadow focus-within:shadow-[var(--w4-focus)] ${
          error ? "border-danger/60" : "border-line focus-within:border-lavender-card-line"
        }`}
      >
        {prefix && <span className="text-muted">{prefix}</span>}
        <input className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint" {...rest} />
        {suffix}
      </span>
      {error ? (
        <span className="mt-1.5 block text-[13px] text-danger">{error}</span>
      ) : (
        hint && <span className="mt-1.5 block text-[13px] text-muted">{hint}</span>
      )}
    </label>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? "bg-accent" : "bg-[#d9d3de]"
      }`}
    >
      <span
        className={`absolute h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-[18px]" : "translate-x-[2px]"}`}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-[9px] bg-seg p-1" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-label={o.title}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex h-8 min-w-9 items-center justify-center rounded-[7px] px-2 text-[13px] transition-colors ${
            value === o.value ? "bg-surface text-accent shadow-[0_1px_2px_rgba(41,38,48,0.06)]" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
