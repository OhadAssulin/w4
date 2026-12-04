import type { AgentRecord } from "@w4/events";
import { CreditCard } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { removeAgent } from "@/core/agents";
import { errorMessage } from "@/core/api";
import { useAgents } from "@/stores/agents";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { planLine } from "../pricing";
import { Panel } from "./Panel";

const date = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—");

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="mt-0.5 text-[14px] text-ink">{value}</dd>
    </div>
  );
}

export function PlanPanel({ agent, onRemoved }: { agent: AgentRecord; onRemoved: () => void }) {
  const install = useAgents((s) => s.installs[agent.id]);
  const me = useSession((s) => s.userId);
  const [busy, setBusy] = useState(false);
  const plan = install?.plan ?? null;
  const remove = async () => {
    const what = plan?.type === "subscription" ? `Cancel your ${plan.label} subscription and remove ${agent.name}?` : `Remove ${agent.name} from your agents?`;
    if (!confirm(`${what} Its settings and permissions are deleted; your conversations stay.`)) return;
    setBusy(true);
    try {
      await removeAgent(agent.id);
      useUi.getState().toast(plan ? `${agent.name} removed. No further charges.` : `${agent.name} removed`, "success");
      onRemoved();
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Plan" icon={<CreditCard size={16} />} hint={planLine(install, agent, me)}>
      {plan ? (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
          <Fact label="Price" value={plan.label} />
          <Fact label="Status" value={install?.status === "trial" ? "Free trial" : install?.status === "past_due" ? "Payment due" : "Active"} />
          <Fact label="Started" value={date(plan.acceptedAt)} />
          {plan.trialEndsAt && <Fact label="Trial ends" value={date(plan.trialEndsAt)} />}
          {plan.renewsAt && <Fact label={install?.status === "trial" ? "First charge" : "Renews"} value={date(plan.renewsAt)} />}
          <Fact label="Payment" value={plan.provider === "simulated" ? "Simulated (no money moves)" : plan.provider} />
        </dl>
      ) : (
        <p className="text-[13px] text-muted">{agent.name} doesn't cost anything.</p>
      )}
      <div className="mt-5 border-t border-line-soft pt-4">
        <Button size="sm" variant="ghost" className="text-danger" loading={busy} onClick={() => void remove()}>
          {plan?.type === "subscription" ? "Cancel subscription and remove" : `Remove ${agent.name}`}
        </Button>
      </div>
    </Panel>
  );
}
