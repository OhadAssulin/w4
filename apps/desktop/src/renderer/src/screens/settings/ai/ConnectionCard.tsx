// Settings → AI → Connection: this computer's setup (desktop: Claude Code's LiteLLM proxy) or an API key
// (OpenAI for GPT, Anthropic for Claude). The key goes straight to the bridge and never comes back.

import type { Vendor } from "@w4/ai";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Segmented, TextField } from "@/components/common/Fields";
import { ai, aiAction, setAiState } from "@/core/ai/store";
import { config } from "@/core/config";
import type { AiKeyInfo, AiState, ConnectionHealth } from "../../../../../shared/ai";
import { Card, StatusPill } from "../parts";
import { useBrand } from "@/core/brand";

const VENDORS: { value: Vendor; label: string; company: string; placeholder: string }[] = [
  { value: "gpt", label: "GPT · OpenAI", company: "OpenAI", placeholder: "sk-…" },
  { value: "claude", label: "Claude · Anthropic", company: "Anthropic", placeholder: "sk-ant-…" },
];

const mac = () => config.platform === "darwin";
const thisComputer = () => (mac() ? "This Mac" : "This computer");
/** Mid-sentence: "this Mac" (Mac keeps its capital). */
const thisComputerInline = () => (mac() ? "this Mac" : "this computer");

function HealthPill({ health }: { health: ConnectionHealth }) {
  if (health.state === "works") return <StatusPill tone="ok">✓ Works</StatusPill>;
  if (health.state === "rejected") return <StatusPill tone="warn">Rejected</StatusPill>;
  if (health.state === "failed") return <StatusPill tone="warn">Can't reach it</StatusPill>;
  return <StatusPill tone="muted">Not tested</StatusPill>;
}

function Choice({ on, label, onPick, pill, children }: { on: boolean; label: string; onPick: () => void; pill?: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-line-soft px-4 py-3.5 last:border-b-0">
      <div className="flex items-center gap-3">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
          <input type="radio" name="ai-source" checked={on} onChange={onPick} aria-label={label} className="h-4 w-4 accent-[var(--w4-accent)]" />
          <span className="text-[14px] font-medium text-ink">{label}</span>
        </label>
        {pill}
      </div>
      <div className="mt-1.5 pl-[26px] text-[13px] leading-[19px] text-muted">{children}</div>
    </div>
  );
}

function DeviceChoice({ state }: { state: AiState }) {
  const [testing, setTesting] = useState(false);
  const { name: brand } = useBrand();
  const { setup, health } = state.device;
  const test = async () => {
    setTesting(true);
    await aiAction(() => ai!.test(), "Couldn't test the connection.");
    setTesting(false);
  };
  const label = `${thisComputer()}'s setup`;
  const pick = () => void aiAction(() => ai!.setSource("device"));
  if (!setup) {
    return (
      <Choice on={state.source === "device"} label={label} onPick={pick} pill={<StatusPill tone="muted">Not found</StatusPill>}>
        <p>No setup found on {thisComputerInline()}. {brand} looks for the LiteLLM proxy Claude Code uses.</p>
        <Button size="sm" className="mt-2" onClick={() => void aiAction(() => ai!.detect())}>Detect again</Button>
      </Choice>
    );
  }
  if (setup.kind === "bedrock-aws") {
    return (
      <Choice on={state.source === "device"} label={label} onPick={pick} pill={<StatusPill tone="muted">Not supported yet</StatusPill>}>
        Claude Code uses Bedrock with an AWS profile here. {brand} can't use that yet: add an API key.
      </Choice>
    );
  }
  return (
    <Choice on={state.source === "device"} label={label} onPick={pick} pill={<HealthPill health={health} />}>
      <p>
        {setup.from === "claude-code" ? "Claude Code's LiteLLM proxy" : "A LiteLLM proxy from the environment"} · {setup.host}
      </p>
      <p>
        {setup.bedrock ? "Bedrock behind it · " : ""}
        {health.state === "works" ? `${health.models} models · ` : ""}Stays on {thisComputerInline()}
      </p>
      {health.state === "rejected" && <p className="mt-1 text-warn-ink">The token Claude Code uses was rejected. Sign in again there, then test.</p>}
      {health.state === "failed" && <p className="mt-1 text-warn-ink">{health.message}</p>}
      <Button size="sm" className="mt-2" loading={testing} onClick={() => void test()}>Test</Button>
    </Choice>
  );
}

function SavedKey({ info, company }: { info: AiKeyInfo; company: string }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2.5">
      <span className="font-mono text-[13px] text-ink-2">•••• {info.last4}</span>
      <HealthPill health={info.health} />
      {info.from && <span>From your {info.from}</span>}
      <Button size="sm" variant="ghost" onClick={() => void aiAction(() => ai!.removeKey(info.vendor))} aria-label={`Remove the ${company} key`}>Remove</Button>
      {info.health.state === "rejected" && <p className="w-full text-warn-ink">{info.health.message}</p>}
    </div>
  );
}

function KeyChoice({ state }: { state: AiState }) {
  const [vendor, setVendor] = useState<Vendor>(state.keys.gpt && !state.keys.claude ? "gpt" : "claude");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const v = VENDORS.find((x) => x.value === vendor)!;
  const saved = state.keys[vendor];
  const save = async () => {
    setSaving(true);
    setError(null);
    const res = await ai!.setKey(vendor, key).catch(() => ({ ok: false as const, error: "Couldn't save the key." }));
    setSaving(false);
    if (!res.ok) return setError(res.error);
    setKey("");
    setAiState(res.state);
  };
  const pill = Object.values(state.keys).some((k) => k.health.state === "works") ? <StatusPill tone="ok">✓ Works</StatusPill> : undefined;
  return (
    <Choice on={state.source === "keys"} label="API key" onPick={() => void aiAction(() => ai!.setSource("keys"))} pill={pill}>
      <Segmented<Vendor> value={vendor} options={VENDORS.map((x) => ({ value: x.value, label: `${x.label}${state.keys[x.value] ? " ✓" : ""}` }))} onChange={(x) => {
          setVendor(x);
          setError(null);
        }}
      />
      {saved ? (
        <SavedKey info={saved} company={v.company} />
      ) : (
        <div className="mt-2.5 flex items-start gap-2 max-[700px]:flex-col max-[700px]:items-stretch">
          <TextField
            className="min-w-0 flex-1"
            type="password"
            aria-label={`${v.company} API key`}
            placeholder={v.placeholder}
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && key.trim() && void save()}
            error={error}
          />
          <Button variant="primary" className="h-11" disabled={!key.trim()} loading={saving} onClick={() => void save()}>Save & test</Button>
        </div>
      )}
      <p className="mt-2">Kept on this device, encrypted. Requests go straight to {v.company}.</p>
    </Choice>
  );
}

export function ConnectionCard({ state }: { state: AiState }) {
  return (
    <Card>
      {state.deviceSupported && <DeviceChoice state={state} />}
      <KeyChoice state={state} />
    </Card>
  );
}
