import { Eye, LogOut } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/common/Button";
import { useAgents } from "@/stores/agents";
import { useUi, type Perspective } from "@/stores/ui";
import { ConversationView } from "../ConversationView";
import { AgentTile } from "../store/AgentTile";
import { closePerspective } from "./actions";
import { PerspectiveSidebar } from "./PerspectiveSidebar";

function Banner({ name, color }: { name: string; color: string }) {
  return (
    <div className="drag flex h-11 shrink-0 items-center gap-2.5 border-b border-line pr-3 pl-[84px] text-[13px] text-ink-2" style={{ background: color }}>
      <Eye size={15} className="shrink-0 text-accent-strong" />
      <span className="min-w-0 flex-1 truncate">
        <b className="font-semibold text-ink">You're viewing W4 as {name}.</b> Read-only: nothing here acts as you or as {name}.
      </span>
      <Button size="sm" variant="dark" icon={<LogOut size={14} />} onClick={closePerspective} className="no-drag">
        Back to my W4
      </Button>
    </div>
  );
}

/** "W4 as <agent>": the agent's conversations you can see, with its messages on its own side. */
export function PerspectiveShell({ perspective }: { perspective: Perspective }) {
  const agent = useAgents((s) => s.catalog.find((a) => a.id === perspective.agentId));
  const loaded = useAgents((s) => s.loaded);
  useEffect(() => {
    if (loaded && !agent) useUi.getState().set({ perspective: null });
  }, [loaded, agent]);
  if (!agent) return null;
  const view = { agentMxid: agent.mxid, agentName: agent.name };
  return (
    <div className="flex h-full flex-col bg-bg">
      <Banner name={agent.name} color={agent.color} />
      <div className="flex min-h-0 flex-1">
        <PerspectiveSidebar agent={agent} roomId={perspective.roomId} />
        <main className="relative flex min-w-0 flex-1 flex-col">
          {perspective.roomId ? (
            <ConversationView key={perspective.roomId} roomId={perspective.roomId} perspective={view} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <AgentTile agent={agent} size={56} />
              <p className="text-[15px] font-medium text-ink">Pick a conversation</p>
              <p className="max-w-[340px] text-[13px] text-muted">This is W4 from {agent.name}'s side: every conversation it's in that you can see, including ones it started for you.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
