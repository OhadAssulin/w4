import type { ConfigField, ConfigValue } from "@w4/events";
import { TextField, Toggle } from "@/components/common/Fields";
import { FieldLabel, TextArea } from "../DeveloperFields";
import { useBrand } from "@/core/brand";

interface Props {
  field: ConfigField;
  value: ConfigValue | undefined;
  /** Secret fields: a value is stored (never shown). */
  stored?: boolean;
  error?: string | null;
  onChange: (v: ConfigValue | null) => void;
}

/** One setting, drawn from the developer's field definition. */
export function SettingField({ field: f, value, stored, error, onChange }: Props) {
  const hint = f.help || undefined;
  const { name: brand } = useBrand();
  switch (f.type) {
    case "boolean":
      return (
        <div className="flex items-start justify-between gap-4 py-1">
          <span>
            <span className="block text-[14px] font-medium text-ink-2">{f.label}</span>
            {hint && <span className="block text-[12px] text-muted">{hint}</span>}
          </span>
          <Toggle label={f.label} checked={value === true} onChange={(v) => onChange(v)} />
        </div>
      );
    case "select":
      return (
        <label className="block">
          <FieldLabel hint={f.required ? "Required" : undefined}>{f.label}</FieldLabel>
          <select
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value || null)}
            className={`h-11 w-full rounded-[9px] border bg-surface px-3 text-[15px] text-ink outline-none focus:border-lavender-card-line ${error ? "border-danger/60" : "border-line"}`}
          >
            <option value="">Choose…</option>
            {f.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          {error ? <span className="mt-1.5 block text-[13px] text-danger">{error}</span> : hint && <span className="mt-1.5 block text-[13px] text-muted">{hint}</span>}
        </label>
      );
    case "long_text":
      return (
        <div>
          <TextArea label={f.label} hint={f.required ? "Required" : undefined} value={typeof value === "string" ? value : ""} placeholder={f.placeholder} onChange={(v) => onChange(v)} />
          {error ? <span className="mt-1.5 block text-[13px] text-danger">{error}</span> : hint && <span className="mt-1.5 block text-[13px] text-muted">{hint}</span>}
        </div>
      );
    case "number":
      return (
        <TextField
          label={f.label}
          type="number"
          min={f.min}
          max={f.max}
          value={typeof value === "number" ? String(value) : ""}
          placeholder={f.placeholder}
          hint={hint}
          error={error}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      );
    case "secret":
      return (
        <TextField
          label={f.label}
          type="password"
          autoComplete="off"
          value={typeof value === "string" ? value : ""}
          placeholder={stored ? "•••••••• saved — type to replace" : f.placeholder}
          hint={hint ?? `Only the agent can read this. ${brand} stores it encrypted and never shows it again.`}
          error={error}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default:
      return (
        <TextField
          label={f.label}
          type={f.type === "url" ? "url" : "text"}
          value={typeof value === "string" ? value : ""}
          placeholder={f.placeholder}
          hint={hint}
          error={error}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}
