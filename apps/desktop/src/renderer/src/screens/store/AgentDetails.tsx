import { isPaid, type AgentRecord } from "@w4/events";
import { ArrowUpRight, BadgeCheck, Check, Lock, MessageCirclePlus, Settings2, ShieldCheck, SlidersHorizontal, Star, UserPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { errorMessage } from "@/core/api";
import { useGoToAgent } from "@/core/go-to-agent";
import { useAgents } from "@/stores/agents";
import { useContacts } from "@/stores/contacts";
import { useSession } from "@/stores/session";
import { useUi, type AccessNext } from "@/stores/ui";
import { AgentTile } from "./AgentTile";
import { CATEGORY_LABEL, isPersonalAgent, SCOPE_LABEL, trustLine } from "./agent-actions";
import { withAccess } from "./access";
import { PriceTag } from "./PriceTag";
import { addLabel, planLine } from "./pricing";
import { YourAgent } from "./PersonaForm";
import { Screenshots } from "./Screenshots";
import { myNameFor, useMyNameFor } from "@/core/agents";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="micro mb-2.5 text-[10px] text-muted">{title}</h3>
      {children}
    </section>
  );
}

function DetailsHeader({ agent }: { agent: AgentRecord }) {
  const mine = useContacts((s) => s.overrides[agent.mxid]?.name);
  return (
    <div className="flex items-start gap-4">
      <AgentTile agent={agent} size={56} />
      <div className="min-w-0 flex-1 pt-0.5">
        <h2 className="truncate text-[22px] leading-[28px] font-semibold tracking-[-0.03em] text-ink">
          {agent.name}
          {mine && <span className="ml-2 text-[14px] font-normal tracking-normal text-muted">you call it {mine}</span>}
        </h2>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
          by {agent.publisher.name}
          {agent.publisher.verified && (
            <span className="inline-flex items-center gap-0.5 text-accent">
              <BadgeCheck size={13} /> Verified
            </span>
          )}
          <span className="text-faint">·</span>
          {CATEGORY_LABEL[agent.category]}
        </p>
      </div>
      <div className="shrink-0 pt-1">
        <PriceTag agent={agent} />
      </div>
    </div>
  );
}

/** Every action first makes sure you have the agent (checkout for paid ones). */
function useDetailsActions(agent: AgentRecord, onClose: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, next: AccessNext, prompt?: string) => {
    setBusy(key);
    try {
      onClose();
      await withAccess(agent, next, prompt);
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

function YourPlan({ agent }: { agent: AgentRecord }) {
  const install = useAgents((s) => s.installs[agent.id]);
  const me = useSession((s) => s.userId);
  const own = agent.ownerId !== null && agent.ownerId === me;
  if (!install && !own) return null;
  return (
    <p className="mt-4 flex items-center gap-2 rounded-[9px] bg-success-soft px-3 py-2 text-[13px] text-success">
      <Check size={14} className="shrink-0" />
      In your agents · {planLine(install, agent, me)}
    </p>
  );
}

function TryAsking({ agent, busy, onAsk }: { agent: AgentRecord; busy: boolean; onAsk: (prompt: string) => void }) {
  if (!agent.starterPrompts.length) return null;
  return (
    <Section title="Try asking">
      <div className="flex flex-wrap gap-1.5">
        {agent.starterPrompts.map((p) => (
          <button
            key={p}
            type="button"
            disabled={busy}
            onClick={() => onAsk(p)}
            className="flex h-8 items-center gap-1.5 rounded-[6px] border border-chip-line bg-surface px-[9px] text-[13px] text-chip-ink transition-colors hover:border-lavender-card-line hover:bg-lavender-card disabled:opacity-60"
          >
            {p}
            <ArrowUpRight size={13} strokeWidth={1.8} />
          </button>
        ))}
      </div>
    </Section>
  );
}

/** What it offers in the @ menu ("@Noa:shortlist …"), and the popup where you choose yours and see their prices. */
function Abilities({ agent }: { agent: AgentRecord }) {
  const name = useMyNameFor(agent);
  if (!agent.abilities.length) return null;
  const paid = agent.abilities.filter((a) => a.pricing && isPaid(a.pricing)).length;
  const shown = agent.abilities.slice(0, 4);
  return (
    <Section title="Abilities">
      <div className="flex flex-wrap items-center gap-1.5" aria-label="Abilities">
        {shown.map((a) => (
          <span key={a.name} className="rounded-[5px] bg-lavender px-1.5 text-[13px] font-medium text-ink" title={a.description}>
            @{name}:{a.name}
          </span>
        ))}
        {agent.abilities.length > shown.length && <span className="text-[13px] text-muted">+{agent.abilities.length - shown.length} more</span>}
      </div>
      <p className="mt-2 text-[13px] text-muted">
        {paid ? `${agent.abilities.length - paid} free, ${paid} paid.` : "All free."} Pick one with @ in a conversation and {name} gets straight to that job.
      </p>
      <button
        type="button"
        onClick={() => useUi.getState().set({ modal: { type: "abilities", agentId: agent.id } })}
        className="mt-2 text-[13px] font-medium text-accent-link hover:underline"
        data-open-abilities
      >
        See all {agent.abilities.length} abilities and choose yours
      </button>
    </Section>
  );
}

export function AgentDetails({ agent, onClose }: { agent: AgentRecord; onClose: () => void }) {
  const install = useAgents((s) => s.installs[agent.id]);
  const me = useSession((s) => s.userId);
  const added = Boolean(install) || (agent.ownerId !== null && agent.ownerId === me);
  const a = useDetailsActions(agent, onClose);
  const trusted = agent.runtime.type === "sdk";
  const isGoTo = useGoToAgent()?.mxid === agent.mxid;
  return (
    <Modal
      label={`${agent.name} details`}
      onClose={onClose}
      width={600}
      footer={
        <>
          {added ? (
            <Button variant="ghost" size="sm" className="mr-auto" icon={<SlidersHorizontal size={14} />} onClick={() => void a.run("configure", "configure")}>
              Settings & permissions
            </Button>
          ) : (
            <Button variant="soft" size="sm" className="mr-auto" loading={a.busy === "configure"} onClick={() => void a.run("configure", "configure")}>
              {addLabel(agent)}
            </Button>
          )}
          <Button variant="secondary" icon={<UserPlus size={15} />} onClick={() => void a.run("add-to", "add-to")}>
            Add to a conversation
          </Button>
          <Button variant="primary" icon={<MessageCirclePlus size={15} />} loading={a.busy === "start"} onClick={() => void a.run("start", "start")}>
            {isPersonalAgent(agent) ? `Open ${myNameFor(agent)}` : "Start a conversation"}
          </Button>
        </>
      }
    >
      <div className="px-6 pt-6 pb-6">
        <DetailsHeader agent={agent} />
        <YourPlan agent={agent} />
        <p className="selectable mt-5 text-[15px] leading-[24px] text-ink-2">{agent.description || agent.tagline}</p>
        {!isGoTo && (
          <button type="button" onClick={() => void a.run("goto", "goto")} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-link hover:underline">
            <Star size={13} /> Make {agent.name} my go-to agent
          </button>
        )}
        <Section title={added ? `Your ${agent.name}` : `Name your ${agent.name}`}>
          <YourAgent agent={agent} />
        </Section>
        {agent.screenshots.length > 0 && (
          <Section title="What it makes">
            <Screenshots shots={agent.screenshots} />
          </Section>
        )}
        <Section title="What it can do">
          <ul className="space-y-2">
            {agent.scopes.map((s) => (
              <li key={s} className="flex items-center gap-2.5 text-[14px] text-ink">
                <Check size={15} className="shrink-0 text-accent" />
                {SCOPE_LABEL[s]}
              </li>
            ))}
          </ul>
        </Section>
        <div className="mt-5 flex gap-2.5 rounded-[10px] border border-lavender-line bg-lavender-card px-3.5 py-3 text-[13px] leading-[19px] text-ink-2">
          {trusted ? <Lock size={16} className="mt-px shrink-0 text-accent" /> : <ShieldCheck size={16} className="mt-px shrink-0 text-accent" />}
          <span>
            {trustLine(agent)} It only joins conversations you invite it to{agent.defaultMode === "mention" ? " and answers when mentioned" : ""}. It can't contact anyone else for you unless you allow it.
          </span>
        </div>
        {agent.config.length > 0 && (
          <Section title="You'll set up">
            <ul className="flex flex-wrap gap-1.5">
              {agent.config.map((f) => (
                <li key={f.key} className="inline-flex items-center gap-1.5 rounded-[6px] border border-line px-2 py-1 text-[12px] text-ink-2">
                  <Settings2 size={12} className="text-accent-icon" />
                  {f.label}
                  {f.required && <span className="text-faint">· required</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        <TryAsking agent={agent} busy={a.busy !== null} onAsk={(p) => void a.run(p, "start", p)} />
        <Abilities agent={agent} />
        {agent.ownerId === me && <p className="mt-5 text-[12px] text-faint">You built this agent. Manage its listing and credentials in the Developer tab.</p>}
      </div>
    </Modal>
  );
}
