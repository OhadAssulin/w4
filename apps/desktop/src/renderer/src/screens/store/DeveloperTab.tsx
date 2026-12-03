import type { AgentCredentials, AgentRecord } from "@w4/events";
import { RotateCw, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { loadAgents } from "@/core/agents";
import { api, errorMessage } from "@/core/api";
import { useAgents } from "@/stores/agents";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { AgentTile } from "./AgentTile";
import { CATEGORY_LABEL } from "./agent-actions";
import { CredentialsPanel } from "./CredentialsPanel";
import { Choice, FieldLabel, ScopePicker, TextArea } from "./DeveloperFields";
import { buildManifest, CATEGORIES, EMPTY_FORM, slugify, type DeveloperForm } from "./developer-form";

function MyAgents({ onRotated }: { onRotated: (c: AgentCredentials, name: string) => void }) {
  const me = useSession((s) => s.userId);
  const catalog = useAgents((s) => s.catalog);
  const mine = useMemo(() => catalog.filter((a) => a.ownerId !== null && a.ownerId === me), [catalog, me]);
  const [busy, setBusy] = useState<string | null>(null);
  if (mine.length === 0) return null;
  const rotate = async (agent: AgentRecord) => {
    if (!confirm(`Rotate ${agent.name}'s credentials? The old token stops working immediately.`)) return;
    setBusy(agent.id);
    try {
      onRotated(await api.rotateAgent(agent.id), agent.name);
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="mb-8 max-w-[760px]">
      <h3 className="mb-3 text-[15px] font-semibold text-ink">Your agents</h3>
      <div className="divide-y divide-line-soft rounded-[12px] border border-lavender-line bg-surface">
        {mine.map((a) => (
          <div key={a.id} className="flex items-center gap-3 px-4 py-3">
            <AgentTile agent={a} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium text-ink">{a.name}</p>
              <p className="truncate text-[12px] text-muted">
                {a.mxid} · {a.runtime.type === "webhook" ? "Webhook" : a.runtime.type === "sdk" ? "SDK" : a.runtime.type} · {a.visibility}
              </p>
            </div>
            <Button size="sm" variant="secondary" icon={<RotateCw size={14} />} loading={busy === a.id} onClick={() => void rotate(a)}>
              Rotate credentials
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}

function useDeveloperForm() {
  const [form, setForm] = useState<DeveloperForm>(EMPTY_FORM);
  const set = <K extends keyof DeveloperForm>(key: K, value: DeveloperForm[K]) =>
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === "name" && !f.idTouched) next.id = slugify(String(value));
      if (key === "id") next.idTouched = true;
      return next;
    });
  return { form, set, reset: () => setForm(EMPTY_FORM) };
}

type SetField = <K extends keyof DeveloperForm>(key: K, value: DeveloperForm[K]) => void;

function FormFields({ form, set, fieldError }: { form: DeveloperForm; set: SetField; fieldError: (f: keyof DeveloperForm) => string | null }) {
  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-4">
        <TextField label="Name" value={form.name} maxLength={40} placeholder="Atlas" onChange={(e) => set("name", e.target.value)} error={fieldError("name")} />
        <TextField label="ID" value={form.id} placeholder="atlas" prefix="@agent-" onChange={(e) => set("id", e.target.value.toLowerCase())} error={fieldError("id")} />
      </div>
      <TextField className="mt-4" label="Tagline" value={form.tagline} maxLength={140} placeholder="Plans thoughtful trips from saved places and budgets." onChange={(e) => set("tagline", e.target.value)} error={fieldError("tagline")} />
      <div className="mt-4">
        <TextArea label="Description" value={form.description} onChange={(v) => set("description", v)} placeholder="What it's good at, and how it works with people." />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-4">
        <TextField label="Avatar" value={form.avatar} maxLength={8} hint="An emoji" onChange={(e) => set("avatar", e.target.value)} />
        <label className="block">
          <FieldLabel>Tile color</FieldLabel>
          <span className="flex h-11 items-center gap-2 rounded-[9px] border border-line bg-surface px-2">
            <input type="color" aria-label="Tile color" value={form.color} onChange={(e) => set("color", e.target.value)} className="h-7 w-9 cursor-default rounded border-0 bg-transparent" />
            <span className="font-mono text-[13px] text-muted">{form.color}</span>
          </span>
        </label>
        <label className="block">
          <FieldLabel>Category</FieldLabel>
          <select value={form.category} onChange={(e) => set("category", e.target.value as DeveloperForm["category"])} className="h-11 w-full rounded-[9px] border border-line bg-surface px-3 text-[15px] text-ink outline-none focus:border-lavender-card-line">
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-5">
        <FieldLabel>How it runs</FieldLabel>
        <Choice
          name="Runtime"
          value={form.runtime}
          onChange={(v) => set("runtime", v)}
          options={[
            { value: "sdk", label: "SDK — your own process", hint: "Holds its own encryption keys. Not even W4 can read its rooms." },
            { value: "webhook", label: "Webhook URL", hint: "Any language. W4 POSTs each turn to you and posts your reply." },
          ]}
        />
        {form.runtime === "webhook" && (
          <TextField className="mt-3" label="Webhook URL" type="url" value={form.webhookUrl} placeholder="https://example.com/w4" onChange={(e) => set("webhookUrl", e.target.value)} error={fieldError("webhookUrl")} />
        )}
      </div>
      <div className="mt-5">
        <FieldLabel>What it may do</FieldLabel>
        <ScopePicker value={form.scopes} onChange={(v) => set("scopes", v)} />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-4">
        <TextField label="Price label" value={form.pricing} maxLength={40} hint="Display only for now" onChange={(e) => set("pricing", e.target.value)} />
        <div>
          <FieldLabel>Who can invite it</FieldLabel>
          <Choice
            name="Visibility"
            value={form.visibility}
            onChange={(v) => set("visibility", v)}
            options={[
              { value: "private", label: "Only me", hint: "Great while you build." },
              { value: "public", label: "Anyone", hint: "Listed in the Agent Store." },
            ]}
          />
        </div>
      </div>
      <div className="mt-4">
        <TextArea label="Starter prompts" hint="One per line, up to 6" rows={3} value={form.starterPrompts} onChange={(v) => set("starterPrompts", v)} placeholder={"Plan a weekend in Lisbon\nFind a quiet café nearby"} />
      </div>
    </>
  );
}

export function DeveloperTab() {
  const { form, set, reset } = useDeveloperForm();
  const publisher = useSession((s) => s.displayName);
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ credentials: AgentCredentials; name: string } | null>(null);
  const fieldError = (f: keyof DeveloperForm) => (error?.field === f ? error.message : null);

  const submit = async () => {
    const built = buildManifest(form, publisher);
    if (!built.ok) {
      setError({ field: built.field, message: built.message });
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await api.registerAgent(built.manifest);
      setResult({ credentials: res.credentials, name: res.agent.name });
      reset();
      void loadAgents();
    } catch (err) {
      setError({ field: "form", message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (result) return <CredentialsPanel credentials={result.credentials} name={result.name} onDone={() => setResult(null)} />;
  return (
    <div>
      <MyAgents onRotated={(credentials, name) => setResult({ credentials, name })} />
      <form
        className="max-w-[760px] rounded-[12px] border border-lavender-line bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-lavender-tile text-accent">
            <Sparkles size={18} />
          </span>
          <div>
            <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">Build an agent</h3>
            <p className="mt-1 text-[14px] leading-[21px] text-muted">
              Register an agent people can invite to their conversations. Run it anywhere with the SDK, or let W4 call your webhook.
            </p>
          </div>
        </div>
        <FormFields form={form} set={set} fieldError={fieldError} />
        {error?.field === "form" && <p className="mt-4 rounded-[8px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error.message}</p>}
        {error && error.field !== "form" && <p className="mt-4 text-[13px] text-danger">{error.message}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={reset}>
            Clear
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Register agent
          </Button>
        </div>
      </form>
    </div>
  );
}
