import type { AgentCredentials, AgentRecord } from "@w4/events";
import { Pencil, RotateCw, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { loadAgents } from "@/core/agents";
import { api, errorMessage } from "@/core/api";
import { useAgents } from "@/stores/agents";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { AgentTile } from "./AgentTile";
import { CredentialsPanel } from "./CredentialsPanel";
import { ConfigFieldsEditor } from "./developer/ConfigFieldsEditor";
import { AbilitiesEditor } from "./developer/AbilitiesEditor";
import { ListingFields } from "./developer/ListingFields";
import { PicturesEditor } from "./developer/PicturesEditor";
import { PricingFields } from "./developer/PricingFields";
import { ScreenshotsEditor } from "./developer/ScreenshotsEditor";
import { buildManifest, EMPTY_FORM, formFromAgent, slugify, type DeveloperForm } from "./developer-form";
import { PriceTag } from "./PriceTag";
import { useBrand } from "@/core/brand";

function YourAgents({ onRotated, onEdit, editing }: { onRotated: (c: AgentCredentials, name: string) => void; onEdit: (a: AgentRecord) => void; editing: string | null }) {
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
          <div key={a.id} className={`flex items-center gap-3 px-4 py-3 ${editing === a.id ? "bg-lavender-card" : ""}`}>
            <AgentTile agent={a} size={32} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 truncate text-[15px] font-medium text-ink">
                {a.name} <PriceTag agent={a} size="sm" />
              </p>
              <p className="truncate text-[12px] text-muted">
                {a.mxid} · {a.runtime.type === "webhook" ? "Webhook" : a.runtime.type === "sdk" ? "SDK" : a.runtime.type} · {a.visibility} · {a.config.length} setting
                {a.config.length === 1 ? "" : "s"} · {a.screenshots.length} screenshot{a.screenshots.length === 1 ? "" : "s"} · {a.installs} install{a.installs === 1 ? "" : "s"}
              </p>
            </div>
            <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => onEdit(a)}>
              Edit listing
            </Button>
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
  return { form, set, load: setForm, reset: () => setForm(EMPTY_FORM) };
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 border-t border-line-soft pt-6">
      <h4 className="text-[15px] font-semibold text-ink">{title}</h4>
      <p className="mt-0.5 mb-4 text-[13px] text-muted">{hint}</p>
      {children}
    </section>
  );
}

export function DeveloperTab() {
  const { form, set, load, reset } = useDeveloperForm();
  const publisher = useSession((s) => s.displayName);
  const { name: brand } = useBrand();
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ credentials: AgentCredentials; name: string } | null>(null);
  const fieldError = (f: keyof DeveloperForm) => (error?.field === f ? error.message : null);

  const submit = async () => {
    const built = buildManifest(form, publisher, brand);
    if (!built.ok) {
      setError({ field: built.field, message: built.message });
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (form.editing) {
        // The API keeps the id; everything else is the new listing.
        const saved = await api.updateAgent(form.editing, built.manifest);
        useUi.getState().toast(`${saved.name}'s listing is updated`, "success");
      } else {
        const res = await api.registerAgent(built.manifest);
        setResult({ credentials: res.credentials, name: res.agent.name });
      }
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
      <YourAgents onRotated={(credentials, name) => setResult({ credentials, name })} onEdit={(a) => load(formFromAgent(a))} editing={form.editing} />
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
            <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">{form.editing ? `Edit ${form.name || "your agent"}` : "Build an agent"}</h3>
            <p className="mt-1 text-[14px] leading-[21px] text-muted">
              Register an agent people can invite to their conversations. Run it anywhere with the SDK, or let {brand} call your webhook.
            </p>
          </div>
        </div>
        <ListingFields form={form} set={set} fieldError={fieldError} />
        <Section title="Profile pictures" hint="How your agent looks in the store and in conversations. People can pick another of your pictures, or their own.">
          <PicturesEditor value={form.pictures} onChange={(v) => set("pictures", v)} />
        </Section>
        <Section title="Price" hint="Free, a free sample, or paid. People confirm the exact price before they add a paid agent.">
          <PricingFields form={form} set={set} error={fieldError("price")} />
        </Section>
        <Section title="Settings" hint="What people fill in when they add your agent. They can change it any time under My agents; your agent reads it through the API.">
          <ConfigFieldsEditor value={form.config} onChange={(v) => set("config", v)} error={fieldError("config")} />
          <div className="mt-5">
            <AbilitiesEditor value={form.abilities} onChange={(v) => set("abilities", v)} error={fieldError("abilities")} />
          </div>
        </Section>
        <Section title="What it makes" hint="Screenshots of conversations it has and apps it builds, for its store page.">
          <ScreenshotsEditor value={form.screenshots} onChange={(v) => set("screenshots", v)} />
        </Section>
        {error?.field === "form" && <p className="mt-4 rounded-[8px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error.message}</p>}
        {error && error.field !== "form" && <p className="mt-4 text-[13px] text-danger">{error.message}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={reset}>
            {form.editing ? "Cancel" : "Clear"}
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            {form.editing ? "Save listing" : "Register agent"}
          </Button>
        </div>
      </form>
    </div>
  );
}
