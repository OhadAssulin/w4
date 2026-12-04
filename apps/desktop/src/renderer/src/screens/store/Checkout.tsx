import { priceTerms, type AgentRecord } from "@w4/events";
import { BadgeCheck, CreditCard, Lock, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { addAgent, loadAgents } from "@/core/agents";
import { errorMessage } from "@/core/api";
import { useAgents } from "@/stores/agents";
import { useUi, type AccessNext } from "@/stores/ui";
import { AgentTile } from "./AgentTile";
import { continueWith } from "./access";
import { addLabel, planLine } from "./pricing";
import { SCOPE_LABEL } from "./agent-actions";

function Summary({ agent }: { agent: AgentRecord }) {
  const p = agent.pricing;
  return (
    <div className="rounded-[12px] border border-lavender-line bg-lavender-card px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] font-medium text-ink-2">{p.type === "subscription" ? "Subscription" : p.type === "usage" ? "Pay as you go" : "One-time purchase"}</span>
        <span className="text-[22px] font-semibold tracking-[-0.02em] text-ink">{p.label}</span>
      </div>
      <p className="mt-1 text-[13px] leading-[19px] text-muted">{priceTerms(p)}</p>
      {p.type === "subscription" && p.trialDays > 0 && (
        <p className="mt-2 text-[13px] font-medium text-success">Nothing to pay today.</p>
      )}
    </div>
  );
}

/** Confirming a paid agent's price before it's added. */
export function CheckoutModal({ agentId, next, prompt, onClose }: { agentId: string; next: AccessNext; prompt?: string; onClose: () => void }) {
  const agent = useAgents((s) => s.catalog.find((a) => a.id === agentId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!agent) return null;
  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const install = await addAgent(agent, true);
      onClose();
      useUi.getState().toast(`${agent.name} is yours. ${planLine(install, agent, null)}.`, "success");
      await continueWith(agent, next, prompt);
    } catch (err) {
      setError(errorMessage(err));
      // The price may have changed: show the current one.
      if ((err as { code?: string }).code === "payment_required") void loadAgents();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      label={`Get ${agent.name}`}
      onClose={onClose}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button variant="primary" icon={<CreditCard size={15} />} loading={busy} onClick={() => void pay()}>
            {addLabel(agent)}
          </Button>
        </>
      }
    >
      <div className="px-6 pt-6 pb-5">
        <div className="flex items-center gap-3.5">
          <AgentTile agent={agent} size={48} />
          <div className="min-w-0">
            <h2 className="truncate text-[19px] font-semibold tracking-[-0.02em] text-ink">Get {agent.name}</h2>
            <p className="mt-0.5 flex items-center gap-1 text-[13px] text-muted">
              by {agent.publisher.name}
              {agent.publisher.verified && <BadgeCheck size={13} className="text-accent" />}
            </p>
          </div>
        </div>
        <div className="mt-5">
          <Summary agent={agent} />
        </div>
        <ul className="mt-4 space-y-1.5 text-[13px] text-ink-2">
          {agent.scopes.slice(0, 4).map((s) => (
            <li key={s} className="flex items-center gap-2">
              <ShieldCheck size={14} className="shrink-0 text-accent-icon" />
              {SCOPE_LABEL[s]}
            </li>
          ))}
        </ul>
        <div className="mt-4 flex gap-2.5 rounded-[10px] border border-line px-3.5 py-3 text-[12px] leading-[18px] text-muted">
          <Lock size={14} className="mt-px shrink-0" />
          <span>
            Payments are simulated in this version: no card is charged and no money moves. You can cancel anytime under <b className="font-medium text-ink-2">My agents</b>.
          </span>
        </div>
        {error && <p className="mt-3 rounded-[8px] bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
