// Your agent: the name you give it (its type's suggestions to pick from), its
// gender (optional) and its picture (one it ships, or your own, cropped to its
// tile). Everyone in your conversations with it sees these: "Leo · Ohad's Artist".
// Before you add it they're what it will be called; after, Save applies them.
import { AGENT_GENDERS, type AgentGender, type AgentPersona, type AgentRecord } from "@w4/events";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Segmented } from "@/components/common/Fields";
import { PickImageButton } from "@/components/common/PickImageButton";
import { defaultPersona, savePersona, usePersonaDraft } from "@/core/agents";
import { errorMessage } from "@/core/api";
import { sameJson } from "@/core/continuity/sync-model";
import { GENDER_LABEL } from "@/core/ownership";
import { useMediaUrl } from "@/hooks/useMedia";
import { useAgents } from "@/stores/agents";
import { useUi } from "@/stores/ui";

function Face({ url }: { url: string }) {
  const src = useMediaUrl(url, 256);
  return src ? <img src={src} alt="" className="h-full w-full object-cover" draggable={false} /> : <span className="skeleton block h-full w-full" />;
}

function Option({ selected, label, onClick, children }: { selected: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected} aria-label={`Show ${label}`} title={label} className="flex w-[64px] flex-col items-center gap-1">
      <span className={`relative block h-[56px] w-[56px] overflow-hidden rounded-[12px] ${selected ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line hover:ring-lavender-card-line"}`}>
        {children}
        {selected && (
          <span className="absolute right-0.5 bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-white">
            <Check size={10} />
          </span>
        )}
      </span>
      <span className="w-full truncate text-center text-[11px] text-muted">{label}</span>
    </button>
  );
}

function PersonaFields({ agent, value, onChange }: { agent: AgentRecord; value: AgentPersona; onChange: (p: AgentPersona) => void }) {
  const pictures = agent.pictures;
  const picked = value.avatarUrl ?? pictures[0]?.url;
  const own = value.avatarUrl && !pictures.some((p) => p.url === value.avatarUrl) ? value.avatarUrl : null;
  const set = (patch: Partial<AgentPersona>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-3.5">
      <label className="block">
        <span className="mb-1 block text-[12px] font-medium text-muted">Name</span>
        <input
          aria-label={`Name for your ${agent.name}`}
          value={value.name ?? ""}
          maxLength={40}
          placeholder={agent.name}
          onChange={(e) => set({ name: e.target.value })}
          className="h-10 w-full rounded-[9px] border border-line bg-surface px-3 text-[15px] text-ink outline-none focus:border-accent"
        />
      </label>
      {agent.suggestedNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Suggested names">
          {agent.suggestedNames.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => set({ name: n })}
              className={`h-7 rounded-full border px-2.5 text-[12px] ${value.name === n ? "border-accent bg-lavender-card text-ink" : "border-chip-line text-chip-ink hover:border-lavender-card-line"}`}
            >
              {n}
            </button>
          ))}
        </div>
      )}
      <div>
        <span className="mb-1 block text-[12px] font-medium text-muted">Gender (optional)</span>
        <Segmented<AgentGender | "none">
          value={value.gender ?? "none"}
          onChange={(g) => set({ gender: g === "none" ? undefined : g })}
          options={[{ value: "none", label: "Not set" }, ...AGENT_GENDERS.map((g) => ({ value: g, label: GENDER_LABEL[g] }))]}
        />
      </div>
      <div>
        <span className="mb-1.5 block text-[12px] font-medium text-muted">Picture</span>
        <div className="flex flex-wrap items-start gap-2">
          {pictures.map((p, i) => (
            <Option key={p.url} selected={picked === p.url} label={p.label || `Picture ${i + 1}`} onClick={() => set({ avatarUrl: i === 0 ? undefined : p.url })}>
              <Face url={p.url} />
            </Option>
          ))}
          {own && (
            <Option selected label="Your photo" onClick={() => undefined}>
              <Face url={own} />
            </Option>
          )}
        </div>
        <PickImageButton shape="rounded" title={`A picture for your ${agent.name}`} variant="ghost" className="mt-2" onPicked={(mxc) => set({ avatarUrl: mxc })}>
          Upload your own
        </PickImageButton>
      </div>
    </div>
  );
}

/**
 * Your <type>: before you add it, the name, gender and picture it will get
 * (kept as a draft that adding uses); once it's yours, edit and Save.
 */
export function YourAgent({ agent }: { agent: AgentRecord }) {
  const install = useAgents((s) => s.installs[agent.id]);
  const draft = usePersonaDraft((s) => s[agent.id]);
  const saved = install?.persona;
  const [value, setValue] = useState<AgentPersona>(() => saved ?? draft ?? defaultPersona(agent));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (saved) setValue(saved);
  }, [saved]);
  const change = (p: AgentPersona) => {
    setValue(p);
    if (!install) usePersonaDraft.setState({ [agent.id]: p });
  };
  const dirty = Boolean(install) && !sameJson({ ...value, name: value.name?.trim() || undefined }, saved ?? {});
  const save = async () => {
    setBusy(true);
    try {
      await savePersona(agent, value);
      useUi.getState().toast(`Saved. Your ${agent.name} is ${value.name?.trim() || agent.name} wherever it's yours.`, "success");
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <PersonaFields agent={agent} value={value} onChange={change} />
      {install ? (
        <div className="mt-3 flex items-center gap-2">
          <Button size="sm" variant="primary" disabled={!dirty} loading={busy} onClick={() => void save()}>
            Save
          </Button>
          {dirty && <span className="text-[12px] text-muted">Everyone in your conversations with it will see this.</span>}
        </div>
      ) : (
        <p className="mt-2.5 text-[12px] text-muted">It'll go by this name when you add it; you can change it later.</p>
      )}
    </div>
  );
}
