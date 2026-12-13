import type { AgentRecord } from "@w4/events";
import { ArrowLeft, BadgeCheck, Eye, MessageCirclePlus, Palette } from "lucide-react";
import { Button } from "@/components/common/Button";
import { errorMessage } from "@/core/api";
import { openPerspective } from "@/screens/perspective/actions";
import { displayName } from "@/core/contacts";
import { useAgents } from "@/stores/agents";
import { useContacts } from "@/stores/contacts";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { AgentTile } from "../AgentTile";
import { CATEGORY_LABEL, isPersonalAgent, startWithAgent } from "../agent-actions";
import { YourAgent } from "../PersonaForm";
import { PriceTag } from "../PriceTag";
import { Panel } from "./Panel";
import { planLine } from "../pricing";
import { ConversationsPanel } from "./ConversationsPanel";
import { PermissionsPanel } from "./PermissionsPanel";
import { PlanPanel } from "./PlanPanel";
import { SettingsPanel } from "./SettingsPanel";
import { myNameFor } from "@/core/agents";
import { useBrand } from "@/core/brand";

function Header({ agent }: { agent: AgentRecord }) {
  useContacts((s) => s.overrides[agent.mxid]);
  const install = useAgents((s) => s.installs[agent.id]);
  const me = useSession((s) => s.userId);
  const { name: brand } = useBrand();
  const start = () => startWithAgent(agent).catch((err) => useUi.getState().toast(errorMessage(err), "error"));
  return (
    <div className="flex items-center gap-4 rounded-[12px] border border-lavender-line bg-surface p-5">
      <AgentTile agent={agent} size={56} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5">
          <h2 className="truncate text-[22px] font-semibold tracking-[-0.03em] text-ink">{displayName(agent.mxid, agent.name)}</h2>
          <PriceTag agent={agent} size="sm" />
        </div>
        <p className="mt-0.5 flex items-center gap-1 text-[13px] text-muted">
          by {agent.publisher.name}
          {agent.publisher.verified && <BadgeCheck size={13} className="text-accent" />}
          <span className="text-faint">·</span> {CATEGORY_LABEL[agent.category]} <span className="text-faint">·</span> {planLine(install, agent, me)}
        </p>
      </div>
      <Button variant="secondary" icon={<MessageCirclePlus size={15} />} onClick={() => void start()}>
        {isPersonalAgent(agent) ? `Open ${myNameFor(agent)}` : "Start a conversation"}
      </Button>
      <Button variant="primary" icon={<Eye size={15} />} onClick={() => openPerspective(agent)}>
        Open {brand} as {myNameFor(agent)}
      </Button>
    </div>
  );
}

/** One agent you added: its plan, the settings you chose, whom it may talk to, and its conversations. */
export function AgentConfig({ agent, onBack }: { agent: AgentRecord; onBack: () => void }) {
  return (
    <div className="max-w-[1040px]">
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-link hover:underline">
        <ArrowLeft size={14} /> My agents
      </button>
      <Header agent={agent} />
      <div className="mt-4">
        <Panel title={`Your ${agent.name}: name, gender and picture`} icon={<Palette size={16} />} hint="Everyone in your conversations with it sees these.">
          <YourAgent agent={agent} />
        </Panel>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] items-start gap-4 max-[1180px]:grid-cols-1">
        <div className="space-y-4">
          <PermissionsPanel agent={agent} />
          <SettingsPanel agent={agent} />
        </div>
        <div className="space-y-4">
          <ConversationsPanel agent={agent} />
          <PlanPanel agent={agent} onRemoved={onBack} />
        </div>
      </div>
    </div>
  );
}
