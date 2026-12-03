import type { AgentRecord } from "@w4/events";
import { ArrowUpRight, BadgeCheck, Check, Lock, MessageCirclePlus, ShieldCheck, Star, UserPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Modal } from "@/components/common/Modal";
import { setInstalled } from "@/core/agents";
import { errorMessage } from "@/core/api";
import { makeGoToAgent, useGoToAgent } from "@/core/go-to-agent";
import { useAgents } from "@/stores/agents";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { AgentTile } from "./AgentTile";
import { CATEGORY_LABEL, isManaged, isPersonalAgent, SCOPE_LABEL, startWithAgent, trustLine } from "./agent-actions";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="micro mb-2.5 text-[10px] text-muted">{title}</h3>
      {children}
    </section>
  );
}

function DetailsHeader({ agent }: { agent: AgentRecord }) {
  return (
    <div className="flex items-start gap-4">
      <AgentTile agent={agent} size={56} />
      <div className="min-w-0 flex-1 pt-0.5">
        <h2 className="truncate text-[22px] leading-[28px] font-semibold tracking-[-0.03em] text-ink">{agent.name}</h2>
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
      <span className="shrink-0 rounded-full bg-lavender px-2.5 py-1 text-[13px] font-semibold text-accent-icon">{agent.pricing.label}</span>
    </div>
  );
}

function useDetailsActions(agent: AgentRecord, onClose: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useUi((s) => s.toast);
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };
  return {
    busy,
    start: (prompt?: string) =>
      run(prompt ?? "start", async () => {
        await startWithAgent(agent, prompt);
        onClose();
      }),
    addTo: () => {
      onClose();
      useUi.getState().set({ modal: { type: "add-agent-to-room", agentMxid: agent.mxid } });
    },
    install: (on: boolean) =>
      run("install", async () => {
        await setInstalled(agent.id, on);
        toast(on ? `${agent.name} is in your agents` : `${agent.name} removed from your agents`, "success");
      }),
    goTo: () =>
      run("goto", async () => {
        const roomId = await makeGoToAgent(agent);
        toast(`${agent.name} is your go-to agent`, "success");
        onClose();
        useUi.getState().go({ type: "room", roomId });
      }),
  };
}

export function AgentDetails({ agent, onClose }: { agent: AgentRecord; onClose: () => void }) {
  const installed = useAgents((s) => s.installed);
  const me = useSession((s) => s.userId);
  const managed = isManaged(agent, installed, me);
  const isInstalled = installed.includes(agent.id);
  const a = useDetailsActions(agent, onClose);
  const trusted = agent.runtime.type === "sdk";
  const isGoTo = useGoToAgent()?.mxid === agent.mxid;
  return (
    <Modal
      label={`${agent.name} details`}
      onClose={onClose}
      width={560}
      footer={
        <>
          <Button variant="ghost" size="sm" className="mr-auto" loading={a.busy === "install"} onClick={() => void a.install(!isInstalled)}>
            {isInstalled ? "Remove from my agents" : "Add to my agents"}
          </Button>
          {!isGoTo && (
            <Button variant="ghost" size="sm" icon={<Star size={14} />} loading={a.busy === "goto"} onClick={() => void a.goTo()}>
              Make my go-to agent
            </Button>
          )}
          <Button variant="secondary" icon={<UserPlus size={15} />} onClick={a.addTo}>
            Add to a conversation
          </Button>
          <Button variant="primary" icon={<MessageCirclePlus size={15} />} loading={a.busy === "start"} onClick={() => void a.start()}>
            {isPersonalAgent(agent) ? `Open ${agent.name}` : "Start a conversation"}
          </Button>
        </>
      }
    >
      <div className="px-6 pt-6 pb-6">
        <DetailsHeader agent={agent} />
        <p className="selectable mt-5 text-[15px] leading-[24px] text-ink-2">{agent.description || agent.tagline}</p>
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
            {trustLine(agent)} It only joins conversations you invite it to{agent.defaultMode === "mention" ? " and answers when mentioned" : ""}.
          </span>
        </div>
        {agent.starterPrompts.length > 0 && (
          <Section title="Try asking">
            <div className="flex flex-wrap gap-1.5">
              {agent.starterPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={a.busy !== null}
                  onClick={() => void a.start(p)}
                  className="flex h-8 items-center gap-1.5 rounded-[6px] border border-chip-line bg-surface px-[9px] text-[13px] text-chip-ink transition-colors hover:border-lavender-card-line hover:bg-lavender-card disabled:opacity-60"
                >
                  {p}
                  <ArrowUpRight size={13} strokeWidth={1.8} />
                </button>
              ))}
            </div>
          </Section>
        )}
        {managed && agent.ownerId === me && (
          <p className="mt-5 text-[12px] text-faint">You built this agent. Manage its credentials in the Developer tab.</p>
        )}
      </div>
    </Modal>
  );
}
