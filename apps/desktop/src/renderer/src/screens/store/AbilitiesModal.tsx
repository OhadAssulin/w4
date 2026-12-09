// An agent's abilities, as the Agent Store shows them: what each does, what it
// costs, and a switch for whether you use it (it shows in your @ menu). Free ones
// are on until you switch them off; a paid one asks you to accept its price first.
import { abilityState, isPaid, priceLabel, priceTerms, type AgentAbility, type AgentRecord, type MyInstall } from "@w4/events";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Toggle } from "@/components/common/Fields";
import { Modal } from "@/components/common/Modal";
import { addAgent, setAbility, useMyNameFor } from "@/core/agents";
import { errorMessage } from "@/core/api";
import { useAgents } from "@/stores/agents";
import { useUi } from "@/stores/ui";
import { isOwn } from "./access";

function Confirm({ ability, busy, onAccept, onCancel }: { ability: AgentAbility; busy: boolean; onAccept: () => void; onCancel: () => void }) {
  const p = ability.pricing!;
  return (
    <div className="mt-2.5 rounded-[10px] border border-lavender-line bg-lavender-card px-3.5 py-3" data-ability-confirm={ability.name}>
      <p className="text-[13px] leading-[19px] text-ink-2">{priceTerms(p)}</p>
      <p className="mt-1 text-[12px] text-muted">Payments are simulated for now: no money moves.</p>
      <div className="mt-2.5 flex gap-2">
        <Button variant="primary" loading={busy} onClick={onAccept}>
          Turn on for {priceLabel(p)}
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

interface RowProps {
  agent: AgentRecord;
  ability: AgentAbility;
  name: string;
  install: MyInstall | undefined;
  /** You may switch it (you added the agent, or it's yours). */
  canChoose: boolean;
  focused: boolean;
}

function AbilityRow({ agent, ability, name, install, canChoose, focused }: RowProps) {
  const own = isOwn(agent);
  const state = abilityState(ability, install?.abilities?.[ability.name]);
  const paid = Boolean(ability.pricing && isPaid(ability.pricing));
  const [confirming, setConfirming] = useState(focused && state.needsPurchase && canChoose && !own);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: "nearest" });
  }, [focused]);
  const set = async (enabled: boolean, accept = false) => {
    setBusy(true);
    try {
      await setAbility(agent, ability.name, enabled, accept);
      setConfirming(false);
      if (accept) useUi.getState().toast(`@${name}:${ability.name} is on`, "success");
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  const onToggle = (on: boolean) => {
    // A paid one you haven't bought: its price first (your own agent's are free for you).
    if (on && state.needsPurchase && !own) setConfirming(true);
    else void set(on);
  };
  const price = own && paid ? "Free for you" : state.priceLabel;
  return (
    <li ref={ref} className={`rounded-[10px] px-3 py-2.5 ${focused ? "bg-lavender-card" : ""}`} data-ability={ability.name}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="rounded-[5px] bg-lavender px-1.5 text-[13.5px] font-medium text-ink">
              @{name}:{ability.name}
            </span>
            <span className={`text-[12px] font-medium ${paid && !own ? "text-ink-2" : "text-success"}`} data-ability-price>
              {price}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-muted">{ability.description}</p>
          {ability.hint && <p className="mt-0.5 text-[12px] text-faint">Write: {ability.hint}</p>}
        </div>
        <Toggle checked={state.enabled} disabled={!canChoose || busy} label={`Use @${name}:${ability.name}`} onChange={onToggle} />
      </div>
      {confirming && <Confirm ability={ability} busy={busy} onAccept={() => void set(true, true)} onCancel={() => setConfirming(false)} />}
    </li>
  );
}

/** "Add Noa to choose its abilities": free agents are added here, paid ones go through checkout. */
function NotAdded({ agent, name }: { agent: AgentRecord; name: string }) {
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (isPaid(agent.pricing)) {
      useUi.getState().set({ modal: { type: "checkout", agentId: agent.id, next: "configure" } });
      return;
    }
    setBusy(true);
    try {
      await addAgent(agent);
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-3 flex items-center justify-between gap-3 rounded-[10px] border border-line px-3.5 py-3" data-abilities-not-added>
      <p className="text-[13px] text-ink-2">Free abilities work for everyone in a conversation with {name}. Add {name} to choose yours or turn on paid ones.</p>
      <Button variant="primary" loading={busy} onClick={() => void add()}>
        Add {name}
      </Button>
    </div>
  );
}

export function AbilitiesModal({ agentId, focus, onClose }: { agentId: string; focus?: string; onClose: () => void }) {
  const agent = useAgents((s) => s.catalog.find((a) => a.id === agentId));
  const install = useAgents((s) => s.installs[agentId]);
  const name = useMyNameFor(agent);
  if (!agent) return null;
  const canChoose = Boolean(install) || isOwn(agent);
  const free = agent.abilities.filter((a) => !(a.pricing && isPaid(a.pricing))).length;
  return (
    <Modal
      title={`${name}'s abilities`}
      subtitle={`Pick one in a conversation with @${name}: it gets straight to that job. ${free === agent.abilities.length ? "All free." : `${free} free, ${agent.abilities.length - free} paid.`}`}
      onClose={onClose}
      width={560}
      label="Abilities"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      {!canChoose && <NotAdded agent={agent} name={name} />}
      {agent.abilities.length === 0 ? (
        <p className="text-[13px] text-muted">{name} doesn't list any abilities yet.</p>
      ) : (
        <ul className="space-y-0.5" aria-label="Abilities" data-abilities-list>
          {agent.abilities.map((a) => (
            <AbilityRow key={a.name} agent={agent} ability={a} name={name} install={install} canChoose={canChoose} focused={a.name === focus} />
          ))}
        </ul>
      )}
    </Modal>
  );
}
