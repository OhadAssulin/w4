import { applySettings, type AgentRecord, type ConfigValue } from "@w4/events";
import { Settings2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { saveAgentSettings, useMyNameFor } from "@/core/agents";
import { errorMessage } from "@/core/api";
import { useAgents } from "@/stores/agents";
import { useUi } from "@/stores/ui";
import { Panel } from "./Panel";
import { SettingField } from "./SettingField";
import { useBrand } from "@/core/brand";

type Draft = Record<string, ConfigValue | null>;

/** The settings the developer asks for, filled in by you, read by the agent through the W4 API. */
export function SettingsPanel({ agent }: { agent: AgentRecord }) {
  const name = useMyNameFor(agent);
  const { name: brand } = useBrand();
  const install = useAgents((s) => s.installs[agent.id]);
  const fields = agent.config;
  const saved = install?.settings ?? {};
  const secrets = install?.secretsSet ?? [];
  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft({}), [install?.updatedAt]);
  const value = (key: string): ConfigValue | undefined => (key in draft ? (draft[key] ?? undefined) : saved[key]);
  const dirty = Object.keys(draft).length > 0;
  const missing = useMemo(() => fields.filter((f) => f.required && saved[f.key] === undefined && !secrets.includes(f.key)), [fields, saved, secrets]);

  if (!fields.length) {
    return (
      <Panel title="Settings" icon={<Settings2 size={16} />} hint={`${name} doesn't ask for any settings.`}>
        <p className="text-[13px] text-muted">Nothing to set up.</p>
      </Panel>
    );
  }
  const save = async () => {
    // Secrets left empty keep their stored value; everything else is sent as is.
    const patch: Draft = {};
    for (const [k, v] of Object.entries(draft)) {
      const f = fields.find((x) => x.key === k);
      if (f?.type === "secret" && (v === "" || v === null)) continue;
      patch[k] = v === "" ? null : v;
    }
    const check = applySettings(fields, saved, patch, secrets);
    if (!check.ok) return setErrors(check.errors);
    setErrors({});
    setBusy(true);
    try {
      await saveAgentSettings(agent.id, patch);
      useUi.getState().toast(`${name}'s settings are saved`, "success");
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      title="Settings"
      icon={<Settings2 size={16} />}
      hint={`${agent.publisher.name} asks for these so ${name} works the way you want. ${name} reads them through the ${brand} API.`}
    >
      {missing.length > 0 && !dirty && (
        <p className="mb-4 rounded-[8px] bg-warn-soft px-3 py-2 text-[13px] text-warn-ink">
          {name} needs {missing.map((f) => f.label).join(", ")} to work well.
        </p>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {fields.map((f) => (
          <SettingField
            key={f.key}
            field={f}
            value={value(f.key)}
            stored={secrets.includes(f.key)}
            error={errors[f.key] ?? null}
            onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))}
          />
        ))}
        <div className="flex justify-end gap-2 pt-1">
          {dirty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft({});
                setErrors({});
              }}
            >
              Discard
            </Button>
          )}
          <Button type="submit" variant="primary" size="sm" disabled={!dirty} loading={busy}>
            Save settings
          </Button>
        </div>
      </form>
    </Panel>
  );
}
