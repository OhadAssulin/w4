import { CONFIG_FIELD_TYPES, type ConfigFieldType } from "@w4/events";
import { Plus, Trash2 } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { FieldLabel } from "../DeveloperFields";
import { keyFor, newField, type FieldDraft } from "../developer-form";

const TYPE_LABEL: Record<ConfigFieldType, string> = {
  text: "Short text",
  long_text: "Long text",
  number: "Number",
  boolean: "On / off",
  select: "Choice",
  url: "Link",
  secret: "Secret (API key…)",
};

function FieldRow({ f, onChange, onRemove }: { f: FieldDraft; onChange: (f: FieldDraft) => void; onRemove: () => void }) {
  const set = <K extends keyof FieldDraft>(k: K, v: FieldDraft[K]) => {
    const next = { ...f, [k]: v };
    if (k === "label" && !f.keyTouched) next.key = keyFor(String(v));
    if (k === "key") next.keyTouched = true;
    onChange(next);
  };
  return (
    <div className="rounded-[10px] border border-line p-3">
      <div className="grid grid-cols-[1.3fr_1fr_150px_auto] items-end gap-2.5">
        <TextField label="Label" value={f.label} maxLength={60} placeholder="Home city" onChange={(e) => set("label", e.target.value)} />
        <TextField label="Key (what your agent reads)" value={f.key} maxLength={40} placeholder="home_city" onChange={(e) => set("key", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} className="font-mono" />
        <label className="block">
          <FieldLabel>Type</FieldLabel>
          <select value={f.type} onChange={(e) => set("type", e.target.value as ConfigFieldType)} className="h-11 w-full rounded-[9px] border border-line bg-surface px-2 text-[14px] text-ink outline-none">
            {CONFIG_FIELD_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <IconButton label={`Remove ${f.label || "setting"}`} onClick={onRemove} className="mb-1.5 h-9 w-9">
          <Trash2 size={16} />
        </IconButton>
      </div>
      <div className="mt-2.5 grid grid-cols-[1.3fr_1fr_auto] items-end gap-2.5">
        <TextField label="Help text" value={f.help} maxLength={200} placeholder="Shown under the field" onChange={(e) => set("help", e.target.value)} />
        {f.type === "select" ? (
          <TextField label="Choices (comma-separated)" value={f.options} placeholder="Frugal, Balanced, Premium" onChange={(e) => set("options", e.target.value)} />
        ) : (
          <TextField label="Placeholder" value={f.placeholder} maxLength={80} placeholder="Lisbon" onChange={(e) => set("placeholder", e.target.value)} disabled={f.type === "boolean"} />
        )}
        <label className="mb-3 flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={f.required} disabled={f.type === "boolean"} onChange={(e) => set("required", e.target.checked)} className="h-4 w-4 accent-[var(--w4-accent)]" />
          Required
        </label>
      </div>
    </div>
  );
}

/** The settings people fill in when they add your agent. Your agent reads the answers via GET /agent-api/installs. */
export function ConfigFieldsEditor({ value, onChange, error }: { value: FieldDraft[]; onChange: (v: FieldDraft[]) => void; error: string | null }) {
  return (
    <div>
      <FieldLabel hint={`${value.length}/20 · read them with agent.installation(userId)`}>Settings people fill in</FieldLabel>
      {value.length === 0 && <p className="mb-2 text-[13px] text-muted">None yet. Ask for what your agent needs to work well for each person: a city, a style, an API key…</p>}
      <div className="space-y-2">
        {value.map((f, i) => (
          <FieldRow key={f.uid} f={f} onChange={(next) => onChange(value.map((x, j) => (j === i ? next : x)))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
        ))}
      </div>
      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
      {value.length < 20 && (
        <button type="button" onClick={() => onChange([...value, newField()])} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-link hover:underline">
          <Plus size={14} /> Add a setting
        </button>
      )}
    </div>
  );
}
