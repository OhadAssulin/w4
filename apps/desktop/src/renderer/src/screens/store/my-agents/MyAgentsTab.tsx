import type { AgentPermissions, AgentRecord } from "@w4/events";
import { ChevronRight, Eye, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/common/Button";
import { agentRooms } from "@/core/perspective";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { AgentTile } from "../AgentTile";
import { planLine } from "../pricing";
import { AgentConfig } from "./AgentConfig";
import { openPerspective } from "@/screens/perspective/actions";
import { myNameFor, useMyNameFor } from "@/core/agents";
import { useBrand } from "@/core/brand";

/** "Only where you add it" or "2 people · any agent". */
export function reachSummary(p: AgentPermissions): string {
  const parts: string[] = [];
  if (p.people.mode === "contacts") parts.push("your contacts");
  else if (p.people.mode === "selected" && p.people.allow.length) parts.push(`${p.people.allow.length} ${p.people.allow.length === 1 ? "person" : "people"}`);
  if (p.groups.mode === "all") parts.push("your groups");
  else if (p.groups.mode === "selected" && p.groups.allow.length) parts.push(`${p.groups.allow.length} group${p.groups.allow.length === 1 ? "" : "s"}`);
  if (p.agents.mode === "any") parts.push("any agent");
  else if (p.agents.mode === "selected" && p.agents.allow.length) parts.push(`${p.agents.allow.length} agent${p.agents.allow.length === 1 ? "" : "s"}`);
  return parts.length ? `May contact ${parts.join(" · ")}` : "Talks only where you add it";
}

function Row({ agent, onOpen }: { agent: AgentRecord; onOpen: () => void }) {
  const name = useMyNameFor(agent);
  const install = useAgents((s) => s.installs[agent.id]);
  const me = useSession((s) => s.userId);
  const rooms = useRooms((s) => s.rooms);
  const count = useMemo(() => agentRooms(Object.values(rooms), agent.mxid).length, [rooms, agent.mxid]);
  const { name: brand } = useBrand();
  const status = install?.status === "trial" ? "Trial" : install?.plan ? "Paid" : null;
  return (
    <div className="flex items-center gap-3.5 px-4 py-3.5">
      <AgentTile agent={agent} size={40} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left" aria-label={`Configure ${name}`}>
        <span className="flex items-center gap-2">
          <span className="truncate text-[15px] font-semibold text-ink">{name}</span>
          {status && <span className={`rounded-full px-1.5 py-px text-[11px] font-medium ${status === "Trial" ? "bg-success-soft text-success" : "bg-warn-soft text-warn-ink"}`}>{status}</span>}
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-muted">
          {name !== agent.name ? `${agent.name} · ` : ""}
          {planLine(install, agent, me)} · {install ? reachSummary(install.permissions) : "Talks only where you add it"} · {count} conversation{count === 1 ? "" : "s"}
        </span>
      </button>
      <Button size="sm" variant="secondary" icon={<Eye size={14} />} onClick={() => openPerspective(agent)}>
        Open {brand} as {name}
      </Button>
      <Button size="sm" variant="ghost" trailing={<ChevronRight size={14} />} onClick={onOpen}>
        Configure
      </Button>
    </div>
  );
}

export function MyAgentsTab({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const { catalog, installs, loaded } = useAgents();
  const mine = useMemo(() => catalog.filter((a) => installs[a.id]).sort((a, b) => myNameFor(a).localeCompare(myNameFor(b))), [catalog, installs]);
  const selected = selectedId ? mine.find((a) => a.id === selectedId) : undefined;
  if (selected) return <AgentConfig agent={selected} onBack={() => onSelect(null)} />;
  if (!loaded) return <div className="skeleton h-40 max-w-[880px] rounded-[12px]" />;
  if (!mine.length) {
    return (
      <div className="flex max-w-[880px] flex-col items-center gap-3 rounded-[12px] border border-dashed border-lavender-line bg-surface py-14 text-center">
        <Sparkles size={22} className="text-accent-icon" />
        <p className="text-[15px] font-medium text-ink">You haven't added any agents yet</p>
        <p className="max-w-[380px] text-[13px] text-muted">Add one from the store. You'll set it up here, choose whom it may talk to, and see its conversations.</p>
        <Button size="sm" variant="primary" onClick={() => useUi.getState().go({ type: "store", tab: "agents" })}>
          Browse agents
        </Button>
      </div>
    );
  }
  return (
    <div className="max-w-[880px] divide-y divide-line-soft rounded-[12px] border border-lavender-line bg-surface">
      {mine.map((a) => (
        <Row key={a.id} agent={a} onOpen={() => onSelect(a.id)} />
      ))}
    </div>
  );
}
