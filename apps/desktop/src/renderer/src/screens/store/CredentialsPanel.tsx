import type { AgentCredentials } from "@w4/events";
import { Check, Copy, KeyRound } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { config } from "@/core/config";
import { quickstart, webhookSnippet } from "./developer-form";
import { useBrand } from "@/core/brand";

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      title="Copy"
      onClick={() =>
        void navigator.clipboard.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        })
      }
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-muted hover:bg-hover hover:text-ink"
    >
      {done ? <Check size={15} className="text-success" /> : <Copy size={15} />}
    </button>
  );
}

function SecretRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-line-soft px-4 py-2.5 last:border-b-0">
      <span className="w-32 shrink-0 text-[13px] text-muted">{label}</span>
      <code className="selectable min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{value}</code>
      <CopyButton value={value} label={label} />
    </div>
  );
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <div className="mt-5">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-[13px] font-medium text-ink-2">{title}</h4>
        <CopyButton value={code} label={title} />
      </div>
      <pre className="selectable scroll-thin overflow-x-auto rounded-[10px] border border-line-soft bg-panel px-4 py-3 font-mono text-[12px] leading-[19px] text-ink">
        {code}
      </pre>
    </div>
  );
}

export function CredentialsPanel({ credentials, name, onDone }: { credentials: AgentCredentials; name: string; onDone: () => void }) {
  const { name: brand } = useBrand();
  return (
    <div className="animate-fade-up max-w-[760px] rounded-[12px] border border-lavender-line bg-surface p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-lavender-tile text-accent">
          <KeyRound size={18} />
        </span>
        <div>
          <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">{name} is registered</h3>
          <p className="mt-1 text-[14px] leading-[21px] text-muted">
            Save these credentials now — we only show them once. You can rotate them later if they leak.
          </p>
        </div>
      </div>
      <div className="mt-5 rounded-[10px] border border-line">
        <SecretRow label="Matrix ID" value={credentials.mxid} />
        <SecretRow label="Homeserver" value={credentials.homeserverUrl} />
        <SecretRow label="Agent token" value={credentials.agentToken} />
        {credentials.webhookSecret && <SecretRow label="Webhook secret" value={credentials.webhookSecret} />}
      </div>
      {credentials.webhookSecret ? (
        <CodeBlock title="Webhook handler (Node)" code={webhookSnippet()} />
      ) : (
        <CodeBlock title="Quickstart (Node, @w4/agent-sdk)" code={quickstart(config.apiUrl, name)} />
      )}
      <p className="mt-3 text-[12px] leading-[18px] text-faint">
        {credentials.webhookSecret
          ? `${brand} POSTs each conversation turn to your URL and posts your JSON reply back into the room.`
          : `Run it with W4_AGENT_TOKEN set. Your process holds its own encryption keys, so ${brand} can't read its conversations.`}
      </p>
      <div className="mt-5 flex justify-end">
        <Button variant="primary" onClick={onDone}>
          I saved them
        </Button>
      </div>
    </div>
  );
}
