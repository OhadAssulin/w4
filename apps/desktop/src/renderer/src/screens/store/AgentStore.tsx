import type { AgentRecord } from "@w4/events";
import { ShieldCheck, ShoppingBag } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { loadAgents } from "@/core/agents";
import { useAgents } from "@/stores/agents";
import { useSession } from "@/stores/session";
import type { View } from "@/stores/ui";
import { AgentCard, AgentCardSkeleton } from "./AgentCard";
import { AgentDetails } from "./AgentDetails";
import { isManaged } from "./agent-actions";
import { CapabilityGrid } from "./CapabilityGrid";
import { DeveloperTab } from "./DeveloperTab";

type Tab = "agents" | "capabilities" | "developer";

const TABS: { id: Tab; label: string }[] = [
  { id: "agents", label: "Agents" },
  { id: "capabilities", label: "Capabilities" },
  { id: "developer", label: "Developer" },
];

const HELPER: Record<Tab, string> = {
  agents: "Agents are participants you can invite to a conversation. Each has a role and a defined scope.",
  capabilities: "Capabilities are skills you can give an agent, one conversation at a time.",
  developer: "Bring your own agent: it joins conversations as an end-to-end encrypted participant.",
};

function StoreHeader() {
  return (
    <header className="drag flex h-[68px] shrink-0 items-center gap-3 border-b border-line-soft bg-header pr-[30px] pl-[26px]">
      <ShoppingBag size={20} strokeWidth={1.6} className="shrink-0 text-muted" />
      <h1 className="flex-1 pl-0.5 text-[17px] font-semibold tracking-[-0.01em] text-ink">Agent Store</h1>
      <span title="Agents only see conversations you invite them to" className="flex h-9 w-9 items-center justify-center text-muted">
        <ShieldCheck size={21} strokeWidth={1.6} />
      </span>
    </header>
  );
}

function TabBar({ tab, onTab, installedOnly, onInstalled }: { tab: Tab; onTab: (t: Tab) => void; installedOnly: boolean; onInstalled: () => void }) {
  return (
    <div className="mt-[33px] flex items-start justify-between">
      <div className="flex gap-[18px]" role="tablist" aria-label="Agent Store sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => onTab(t.id)}
            className={`border-b-2 pb-[11px] text-[14px] transition-colors ${
              tab === t.id ? "border-lavender-card-line font-medium text-ink-2" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab !== "developer" && (
        <button
          type="button"
          aria-pressed={installedOnly}
          onClick={onInstalled}
          className={`-mt-[5px] flex h-9 items-center rounded-[8px] border px-[10px] text-[14px] transition-colors ${
            installedOnly ? "border-lavender-card-line bg-lavender text-accent-strong" : "border-line bg-surface text-ink-2 hover:border-lavender-card-line"
          }`}
        >
          Installed
        </button>
      )}
    </div>
  );
}

function AgentGrid({ agents, onOpen, installedOnly }: { agents: AgentRecord[]; onOpen: (a: AgentRecord) => void; installedOnly: boolean }) {
  const { loaded, error, installed } = useAgents();
  const me = useSession((s) => s.userId);
  if (!loaded) {
    return (
      <div className="grid grid-cols-3 gap-4 max-[1180px]:grid-cols-2">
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
  if (agents.length === 0) {
    return (
      <p className="py-16 text-center text-[14px] text-muted">
        {installedOnly ? "You haven't added any agents yet. Turn off “Installed” to browse the store." : "No agents are published yet."}
      </p>
    );
  }
  return (
    <div className="grid grid-cols-3 gap-4 max-[1180px]:grid-cols-2">
      {agents.map((a) => (
        <AgentCard key={a.id} agent={a} managed={isManaged(a, installed, me)} onOpen={onOpen} />
      ))}
    </div>
  );
}

export function AgentStore({ view }: { view: Extract<View, { type: "store" }> }) {
  const { catalog, capabilities, installed, loaded } = useAgents();
  const me = useSession((s) => s.userId);
  const [tab, setTab] = useState<Tab>(view.tab ?? "agents");
  const [installedOnly, setInstalledOnly] = useState(false);
  const [detailsId, setDetailsId] = useState<string | null>(view.agentId ?? null);

  useEffect(() => {
    if (!useAgents.getState().loaded) void loadAgents();
  }, []);
  useEffect(() => setTab(view.tab ?? "agents"), [view.tab]);
  useEffect(() => setDetailsId(view.agentId ?? null), [view.agentId]);

  const agents = useMemo(() => {
    const visible = catalog.filter((a) => a.visibility === "public" || a.ownerId === me);
    return installedOnly ? visible.filter((a) => isManaged(a, installed, me)) : visible;
  }, [catalog, installed, installedOnly, me]);
  const details = detailsId ? catalog.find((a) => a.id === detailsId) : undefined;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-header">
      <StoreHeader />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="px-[30px] pt-[28px] pb-10">
          <p className="micro text-[12px] tracking-[0.12em] text-muted">A little extra capability</p>
          <h2 className="mt-[9px] text-[26px] leading-[34px] font-semibold tracking-[-0.035em] text-ink">Good company for your ideas.</h2>
          <p className="mt-[5px] text-[15px] text-muted">Invite an agent with a distinct job. Or give your existing agent a new skill.</p>
          <TabBar tab={tab} onTab={setTab} installedOnly={installedOnly} onInstalled={() => setInstalledOnly((v) => !v)} />
          <p className="mt-[34px] mb-[22px] text-[13px] text-accent-icon">{HELPER[tab]}</p>
          {tab === "agents" && <AgentGrid agents={agents} installedOnly={installedOnly} onOpen={(a) => setDetailsId(a.id)} />}
          {tab === "capabilities" && <CapabilityGrid capabilities={capabilities} loaded={loaded} />}
          {tab === "developer" && <DeveloperTab />}
          {tab !== "developer" && <p className="mt-8 text-[12px] text-faint">Agents only see conversations you invite them to.</p>}
        </div>
      </div>
      {details && <AgentDetails agent={details} onClose={() => setDetailsId(null)} />}
    </div>
  );
}
