import { Eye, LogOut } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/common/Button";
import { usePhone } from "@/hooks/usePhone";
import { useAgents } from "@/stores/agents";
import { useUi, type Perspective } from "@/stores/ui";
import { ConversationView } from "../ConversationView";
import { AgentTile } from "../store/AgentTile";
import { closePerspective } from "./actions";
import { PerspectiveSidebar } from "./PerspectiveSidebar";
import { useMyNameFor } from "@/core/agents";
import { useBrand } from "@/core/brand";

function Banner({ name, color, phone }: { name: string; color: string; phone: boolean }) {
  const { name: brand } = useBrand();
  return (
    <div className={`drag flex h-11 shrink-0 items-center gap-2.5 border-b border-line pr-3 text-[13px] text-ink-2 ${phone ? "pl-4" : "pl-[84px]"}`} style={{ background: color }}>
      <Eye size={15} className="shrink-0 text-accent-strong" />
      <span className="min-w-0 flex-1 truncate">
        <b className="font-semibold text-ink">{phone ? `${brand} as ${name}` : `You're viewing ${brand} as ${name}.`}</b>
        {!phone && ` Read-only: nothing here acts as you or as ${name}.`}
      </span>
      <Button size="sm" variant="dark" icon={<LogOut size={14} />} onClick={closePerspective} className="no-drag">
        {phone ? `My ${brand}` : `Back to my ${brand}`}
      </Button>
    </div>
  );
}

/** "W4 as <agent>": the agent's conversations you can see, with its messages on its own side. */
export function PerspectiveShell({ perspective }: { perspective: Perspective }) {
  const agent = useAgents((s) => s.catalog.find((a) => a.id === perspective.agentId));
  // Your name for it ("W4 as Yael"), not what it is ("Planner").
  const name = useMyNameFor(agent);
  const loaded = useAgents((s) => s.loaded);
  const phone = usePhone();
  const { name: brand } = useBrand();
  useEffect(() => {
    if (loaded && !agent) useUi.getState().set({ perspective: null });
  }, [loaded, agent]);
  if (!agent) return null;
  const view = { agentMxid: agent.mxid, agentName: name };
  if (phone) {
    // One screen at a time: the agent's conversations, or one of them (Back returns to the list).
    return (
      <div className="flex h-full flex-col bg-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <Banner name={name} color={agent.color} phone />
        {perspective.roomId ? (
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <ConversationView key={perspective.roomId} roomId={perspective.roomId} perspective={view} />
          </main>
        ) : (
          <PerspectiveSidebar agent={agent} roomId={null} phone />
        )}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col bg-bg">
      <Banner name={name} color={agent.color} phone={false} />
      <div className="flex min-h-0 flex-1">
        <PerspectiveSidebar agent={agent} roomId={perspective.roomId} />
        <main className="relative flex min-w-0 flex-1 flex-col">
          {perspective.roomId ? (
            <ConversationView key={perspective.roomId} roomId={perspective.roomId} perspective={view} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <AgentTile agent={agent} size={56} />
              <p className="text-[15px] font-medium text-ink">Pick a conversation</p>
              <p className="max-w-[340px] text-[13px] text-muted">This is {brand} from {agent.name}'s side: every conversation it's in that you can see, including ones it started for you.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
