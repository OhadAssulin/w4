// What your agent offers in the @ menu: "@Atlas:plan …". Picking one tells it the
// job before it reads anything. SDK agents can also publish them from code
// (agent.ability(), PUT /agent-api/abilities).
import { MAX_ABILITIES } from "@w4/events";
import { Plus, Trash2 } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { FieldLabel } from "../DeveloperFields";
import { abilityName, newAbility, type AbilityDraft } from "../developer-abilities";

function AbilityRow({ a, onChange, onRemove }: { a: AbilityDraft; onChange: (a: AbilityDraft) => void; onRemove: () => void }) {
  return (
    <div className="grid grid-cols-[150px_1.4fr_1fr_auto] items-end gap-2.5 rounded-[10px] border border-line p-3 max-[700px]:grid-cols-1">
      <TextField label="Name" value={a.name} maxLength={24} placeholder="plan" prefix=":" onChange={(e) => onChange({ ...a, name: abilityName(e.target.value) })} />
      <TextField label="What it does" value={a.description} maxLength={100} placeholder="Plan a trip day by day" onChange={(e) => onChange({ ...a, description: e.target.value })} />
      <TextField label="Hint (what to write next)" value={a.hint} maxLength={60} placeholder="where, when, budget" onChange={(e) => onChange({ ...a, hint: e.target.value })} />
      <IconButton label={`Remove ${a.name || "ability"}`} onClick={onRemove} className="mb-1.5 h-9 w-9">
        <Trash2 size={16} />
      </IconButton>
    </div>
  );
}

export function AbilitiesEditor({ value, onChange, error }: { value: AbilityDraft[]; onChange: (v: AbilityDraft[]) => void; error: string | null }) {
  return (
    <div>
      <FieldLabel hint={`${value.length}/${MAX_ABILITIES} · people pick them with @`}>Abilities</FieldLabel>
      {value.length === 0 && <p className="mb-2 text-[13px] text-muted">None yet. Name the jobs your agent does best, so people can ask for one directly and it can answer faster.</p>}
      <div className="space-y-2">
        {value.map((a, i) => (
          <AbilityRow key={a.uid} a={a} onChange={(next) => onChange(value.map((x, j) => (j === i ? next : x)))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
        ))}
      </div>
      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
      {value.length < MAX_ABILITIES && (
        <button type="button" onClick={() => onChange([...value, newAbility()])} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-link hover:underline">
          <Plus size={14} /> Add an ability
        </button>
      )}
    </div>
  );
}
