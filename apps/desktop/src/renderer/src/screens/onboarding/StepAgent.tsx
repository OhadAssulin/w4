// Onboarding: pick a go-to agent from the Agent Store (or skip). W4 has no
// built-in agent; this is just a first look at the store.
import { isPaid, type AgentRecord } from "@w4/events";
import { ArrowRight, Check, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AgentAvatar } from "@/components/common/AgentAvatar";
import { AgentBadge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { loadAgents } from "@/core/agents";
import { makeGoToAgent } from "@/core/go-to-agent";
import { useAgents } from "@/stores/agents";
import { Accent, PreviewStage, StepHeading } from "./OnboardingFrame";
import { defaultPersona, myNameFor, usePersonaDraft } from "@/core/agents";

/** A few free agents to start with: personal ones first, then the rest of the store. Paid ones wait for the store's checkout. */
export function useStarterAgents(): { agents: AgentRecord[]; loaded: boolean } {
  const { catalog, loaded } = useAgents();
  useEffect(() => {
    if (!useAgents.getState().loaded) void loadAgents();
  }, []);
  const agents = useMemo(() => {
    const listed = catalog.filter((a) => a.visibility === "public" && !isPaid(a.pricing));
    const rank = (a: AgentRecord) => (a.category === "personal" ? 0 : a.category === "planning" ? 1 : 2);
    return [...listed].sort((a, b) => rank(a) - rank(b) || b.installs - a.installs).slice(0, 3);
  }, [catalog]);
  return { agents, loaded };
}

export function AgentPreview({ agent }: { agent: AgentRecord | undefined }) {
  return (
    <PreviewStage>
      {agent ? (
        <>
          <div className="flex h-6 items-center gap-2">
            <AgentAvatar size={24} color={agent.color} emoji={agent.avatar} />
            <span className="text-[13px] font-semibold text-ink-2">{myNameFor(agent)}</span>
            <AgentBadge />
            <span className="flex-1" />
            <span className="text-[13px] text-muted">Now</span>
          </div>
          <div className="mt-[7px] rounded-[10px] border border-line bg-surface px-[15px] py-[10px] text-[16px] leading-[25px] text-ink">
            Hi! I'm {myNameFor(agent)}, your {agent.name}. {agent.tagline}
          </div>
          <p className="mt-5 text-[13px] leading-[20px] text-muted">
            {agent.name} agents are published by {agent.publisher.name} and run on their own. Agents only read the conversations you invite them to.
          </p>
        </>
      ) : (
        <p className="text-[14px] leading-[21px] text-muted">Agents are participants you invite into conversations. Each has its own job, and its own encryption keys.</p>
      )}
    </PreviewStage>
  );
}

interface Props {
  selected: AgentRecord | undefined;
  onSelect: (agent: AgentRecord) => void;
  onDone: (roomId: string) => void;
  onSkip: () => void;
}

export function StepAgent({ selected, onSelect, onDone, onSkip }: Props) {
  const { agents, loaded } = useStarterAgents();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = selected ?? agents[0];
  // Re-render as you type its name.
  const drafts = usePersonaDraft((s) => s);
  useEffect(() => {
    if (!selected && agents[0]) onSelect(agents[0]);
  }, [agents, selected, onSelect]);

  const start = async () => {
    if (!pick) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await makeGoToAgent(pick));
    } catch {
      setError(`${myNameFor(pick)} couldn't join right now. Check your connection and try again.`);
      setBusy(false);
    }
  };

  return (
    <div>
      <StepHeading lead="Pick an agent to keep in its own conversation. You can add more, or change your mind, any time in the Agent Store.">
        Meet your <Accent>first agent.</Accent>
      </StepHeading>
      {loaded && !agents.length ? (
        <p className="mt-8 rounded-[14px] border border-line bg-surface p-5 text-[14px] leading-[21px] text-muted">
          The Agent Store doesn't have any agents yet. You'll find them there once developers publish some.
        </p>
      ) : (
        <div className="mt-8 space-y-2.5" role="radiogroup" aria-label="Agents">
          {(loaded ? agents : [undefined, undefined, undefined]).map((a, i) =>
            a ? (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={pick?.id === a.id}
                onClick={() => onSelect(a)}
                className={`flex w-full items-center gap-4 rounded-[14px] border p-4 text-left transition-colors ${
                  pick?.id === a.id ? "border-accent bg-lavender-card" : "border-line bg-surface hover:border-lavender-card-line"
                }`}
              >
                <AgentAvatar size={44} rounded="lg" color={a.color} emoji={a.avatar} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">
                    {myNameFor(a)}
                    {myNameFor(a) !== a.name && <span className="ml-1.5 text-[13px] font-normal text-muted">{a.name}</span>}
                  </span>
                  <span className="line-clamp-2 text-[13px] leading-[19px] text-muted">{a.tagline}</span>
                </span>
                {pick?.id === a.id && <Check size={18} className="shrink-0 text-accent" />}
              </button>
            ) : (
              <div key={i} className="skeleton h-[78px] rounded-[14px]" />
            ),
          )}
        </div>
      )}
      {pick && (
        // Yours from the start: call it what you like (you can change it later).
        <label className="mt-5 flex items-center gap-3 text-[14px] text-ink-2">
          Call your {pick.name}
          <input
            aria-label={`Name for your ${pick.name}`}
            value={drafts[pick.id]?.name ?? defaultPersona(pick).name ?? ""}
            maxLength={40}
            placeholder={pick.name}
            onChange={(e) => usePersonaDraft.setState({ [pick.id]: { ...drafts[pick.id], name: e.target.value } })}
            className="h-9 w-[180px] rounded-[9px] border border-line bg-surface px-3 text-[15px] text-ink outline-none focus:border-accent"
          />
        </label>
      )}
      {error && <p className="mt-4 text-[13px] text-danger">{error}</p>}
      <div className="mt-7 flex items-center gap-4">
        {pick && (
          <Button variant="cta" size="lg" className="min-w-[208px] justify-between" loading={busy} trailing={error ? <RefreshCw size={16} /> : <ArrowRight size={17} />} onClick={() => void start()}>
            {busy ? `Inviting ${myNameFor(pick)}…` : error ? "Try again" : `Say hi to ${myNameFor(pick)}`}
          </Button>
        )}
        <button type="button" onClick={onSkip} className="text-[14px] text-muted underline-offset-2 hover:text-ink hover:underline">
          {pick ? "Skip for now" : "Continue"}
        </button>
      </div>
    </div>
  );
}
