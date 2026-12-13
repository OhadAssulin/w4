// The listing part of the Developer form: who the agent is and how it runs.
import { TextField } from "@/components/common/Fields";
import { CATEGORY_LABEL } from "../agent-actions";
import { Choice, FieldLabel, ScopePicker, TextArea } from "../DeveloperFields";
import { CATEGORIES, type DeveloperForm } from "../developer-form";
import { useBrand } from "@/core/brand";

export type SetField = <K extends keyof DeveloperForm>(key: K, value: DeveloperForm[K]) => void;

export function ListingFields({ form, set, fieldError }: { form: DeveloperForm; set: SetField; fieldError: (f: keyof DeveloperForm) => string | null }) {
  const { name: brand } = useBrand();
  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-4">
        <TextField label="Name" value={form.name} maxLength={40} placeholder="Atlas" onChange={(e) => set("name", e.target.value)} error={fieldError("name")} />
        <TextField label="ID" value={form.id} placeholder="atlas" prefix="@agent-" disabled={form.editing !== null} hint={form.editing ? "Ids never change" : undefined} onChange={(e) => set("id", e.target.value.toLowerCase())} error={fieldError("id")} />
      </div>
      <TextField className="mt-4" label="Tagline" value={form.tagline} maxLength={140} placeholder="Plans thoughtful trips from saved places and budgets." onChange={(e) => set("tagline", e.target.value)} error={fieldError("tagline")} />
      <div className="mt-4">
        <TextArea label="Description" value={form.description} onChange={(v) => set("description", v)} placeholder="What it's good at, and how it works with people." />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-4 max-[700px]:grid-cols-1">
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
            { value: "sdk", label: "SDK — your own process", hint: `Holds its own encryption keys. Not even ${brand} can read its rooms.` },
            { value: "webhook", label: "Webhook URL", hint: `Any language. ${brand} POSTs each turn to you and posts your reply.` },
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
      <div className="mt-5">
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

