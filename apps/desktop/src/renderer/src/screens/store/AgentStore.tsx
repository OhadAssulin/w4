import type { AgentRecord } from "@w4/events";
import { ShieldCheck, ShoppingBag } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { loadAgents } from "@/core/agents";
import { useAgents } from "@/stores/agents";
import { useSession } from "@/stores/session";
import type { StoreTab, View } from "@/stores/ui";
import { useUi } from "@/stores/ui";
import { AgentCard, AgentCardSkeleton } from "./AgentCard";
import { AgentDetails } from "./AgentDetails";
import { isManaged } from "./agent-actions";
import { CapabilityGrid } from "./CapabilityGrid";
import { DeveloperTab } from "./DeveloperTab";
import { ScreenHeader } from "@/screens/settings/parts";
import { MyAgentsTab } from "./my-agents/MyAgentsTab";

const HELPER: Record<StoreTab, string> = {
  agents: "Agents are participants you can invite to a conversation. Each has a role and a defined scope.",
  mine: "The agents you added: their plan, the settings you chose, and whom they may talk to for you.",
  capabilities: "Capabilities are skills you can give an agent, one conversation at a time.",
  developer: "Bring your own agent: it joins conversations as an end-to-end encrypted participant.",
};

function StoreHeader() {
  // The settings' header: on a phone it has a back button to the list.
  return (
    <ScreenHeader icon={<ShoppingBag size={20} strokeWidth={1.6} />} title="Agent Store">
      <span title="Agents only see conversations you invite them to" className="flex h-9 w-9 items-center justify-center text-muted">
        <ShieldCheck size={21} strokeWidth={1.6} />
      </span>
    </ScreenHeader>
  );
}

function TabBar({ tab, onTab }: { tab: StoreTab; onTab: (t: StoreTab) => void }) {
  const mine = useAgents((s) => Object.keys(s.installs).length);
  const tabs: { id: StoreTab; label: string }[] = [
    { id: "agents", label: "Agents" },
    { id: "mine", label: mine ? `My agents · ${mine}` : "My agents" },
    { id: "capabilities", label: "Capabilities" },
    { id: "developer", label: "Developer" },
  ];
  return (
    <div className="no-scrollbar mt-[33px] flex gap-[18px] overflow-x-auto max-[700px]:-mx-5 max-[700px]:mt-6 max-[700px]:px-5" role="tablist" aria-label="Agent Store sections">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          onClick={() => onTab(t.id)}
          className={`shrink-0 border-b-2 pb-[11px] text-[14px] whitespace-nowrap transition-colors ${
            tab === t.id ? "border-lavender-card-line font-medium text-ink-2" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function AgentGrid({ agents, onOpen }: { agents: AgentRecord[]; onOpen: (a: AgentRecord) => void }) {
  const { loaded, error, installed } = useAgents();
  const me = useSession((s) => s.userId);
  if (!loaded) {
    return (
      <div className="grid grid-cols-3 gap-4 max-[1180px]:grid-cols-2 max-[700px]:grid-cols-1">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <AgentCardSkeleton key={i} />
        ))}
      </div>
    );
  }
  if (error && agents.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-[15px] font-medium text-ink">The Agent Store isn't reachable right now</p>
        <p className="max-w-[360px] text-[13px] text-muted">{error}</p>
        <Button size="sm" onClick={() => void loadAgents()}>
          Try again
        </Button>
      </div>
    );
  }
  if (agents.length === 0) return <p className="py-16 text-center text-[14px] text-muted">No agents are published yet.</p>;
  return (
    <div className="grid grid-cols-3 gap-4 max-[1180px]:grid-cols-2 max-[700px]:grid-cols-1">
      {agents.map((a) => (
        <AgentCard key={a.id} agent={a} managed={isManaged(a, installed, me)} onOpen={onOpen} />
      ))}
    </div>
  );
}

export function AgentStore({ view }: { view: Extract<View, { type: "store" }> }) {
  const { catalog, capabilities, loaded } = useAgents();
  const me = useSession((s) => s.userId);
  const tab = view.tab ?? "agents";
  const [detailsId, setDetailsId] = useState<string | null>(tab === "agents" ? (view.agentId ?? null) : null);
  const go = (patch: Partial<Extract<View, { type: "store" }>>) => useUi.getState().go({ type: "store", ...patch });

  useEffect(() => {
    if (!useAgents.getState().loaded) void loadAgents();
  }, []);
  useEffect(() => setDetailsId(tab === "agents" ? (view.agentId ?? null) : null), [view.agentId, tab]);

  const agents = useMemo(() => catalog.filter((a) => a.visibility === "public" || a.ownerId === me), [catalog, me]);
  const details = detailsId ? catalog.find((a) => a.id === detailsId) : undefined;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-header">
      <StoreHeader />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="px-[30px] pt-[28px] pb-10 max-[700px]:px-5 max-[700px]:pt-5">
          <p className="micro text-[12px] tracking-[0.12em] text-muted">A little extra capability</p>
          <h2 className="mt-[9px] text-[26px] leading-[34px] font-semibold tracking-[-0.035em] text-ink">Good company for your ideas.</h2>
          <p className="mt-[5px] text-[15px] text-muted">Invite an agent with a distinct job. Or give your existing agent a new skill.</p>
          <TabBar tab={tab} onTab={(t) => go({ tab: t })} />
          <p className="mt-[34px] mb-[22px] text-[13px] text-accent-icon">{HELPER[tab]}</p>
          {tab === "agents" && <AgentGrid agents={agents} onOpen={(a) => setDetailsId(a.id)} />}
          {tab === "mine" && <MyAgentsTab selectedId={view.agentId ?? null} onSelect={(agentId) => go({ tab: "mine", ...(agentId ? { agentId } : {}) })} />}
          {tab === "capabilities" && <CapabilityGrid capabilities={capabilities} loaded={loaded} />}
          {tab === "developer" && <DeveloperTab />}
          {(tab === "agents" || tab === "capabilities") && <p className="mt-8 text-[12px] text-faint">Agents only see conversations you invite them to.</p>}
        </div>
      </div>
      {details && <AgentDetails agent={details} onClose={() => setDetailsId(null)} />}
    </div>
  );
}
