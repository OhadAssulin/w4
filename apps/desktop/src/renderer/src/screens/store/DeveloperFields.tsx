import type { AgentScope } from "@w4/events";
import type { ReactNode } from "react";
import { SCOPE_LABEL } from "./agent-actions";
import { ALL_SCOPES } from "./developer-form";

export function FieldLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <span className="mb-1.5 flex items-baseline justify-between text-[13px] font-medium text-ink-2">
      {children}
      {hint && <span className="text-[12px] font-normal text-faint">{hint}</span>}
    </span>
  );
}

export function TextArea({
  label,
  value,
  onChange,
  placeholder,
  rows = 3,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  hint?: ReactNode;
}) {
  return (
    <label className="block">
      <FieldLabel hint={hint}>{label}</FieldLabel>
      <textarea
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="scroll-thin block w-full resize-none rounded-[9px] border border-line bg-surface px-3 py-2.5 text-[15px] leading-[22px] text-ink outline-none placeholder:text-faint focus:border-lavender-card-line focus:shadow-[var(--w4-focus)]"
      />
    </label>
  );
}

export function Choice<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: { value: T; label: string; hint: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-[10px] border px-3.5 py-3 text-left transition-colors ${
            value === o.value ? "border-lavender-card-line bg-lavender-card" : "border-line bg-surface hover:border-lavender-card-line"
          }`}
        >
          <span className={`block text-[14px] font-medium ${value === o.value ? "text-accent-strong" : "text-ink"}`}>{o.label}</span>
          <span className="mt-0.5 block text-[12px] leading-[17px] text-muted">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}

export function ScopePicker({ value, onChange }: { value: AgentScope[]; onChange: (v: AgentScope[]) => void }) {
  return (
    <div className="space-y-1.5">
      {ALL_SCOPES.map((s) => {
        const on = value.includes(s);
        return (
          <label key={s} className="flex cursor-default items-center gap-2.5 text-[14px] text-ink">
            <input
              type="checkbox"
              checked={on}
              onChange={() => onChange(on ? value.filter((x) => x !== s) : [...value, s])}
              className="h-4 w-4 accent-[var(--w4-accent)]"
            />
            {SCOPE_LABEL[s]}
          </label>
        );
      })}
    </div>
  );
}
