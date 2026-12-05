// An agent's profile: what kind of agent it is (its Agent Store page, unless
// it's yours), whose it is, its gender. For your own agent, also where it is,
// how it takes part in each conversation, and whom it may reach out to for you.
import type { AgentRecord } from "@w4/events";
import { ArrowUpRight, Eye, SlidersHorizontal } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/common/Button";
import { agentRecord } from "@/core/identity";
import { GENDER_LABEL, ownerOf, participation, permissionLines, personaIn, sharedRooms } from "@/core/ownership";
import type { RoomSummary } from "@/core/types";
import { openPerspective } from "@/screens/perspective/actions";
import { SCOPE_LABEL } from "@/screens/store/agent-actions";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { ProfileSection, RoomList } from "./RoomList";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 py-1">
      <span className="w-[72px] shrink-0 text-[12px] text-muted">{label}</span>
      <span className="min-w-0 flex-1 text-[14px] text-ink">{children}</span>
    </div>
  );
}

const closeAnd = (fn: () => void) => () => {
  useUi.getState().set({ modal: null });
  fn();
};

function YourAgentDetails({ agent, rec }: { agent: string; rec: AgentRecord }) {
  const rooms = useRooms((s) => s.rooms);
  const me = useSession((s) => s.userId);
  const install = useAgents((s) => s.installs[rec.id]);
  const catalog = useAgents((s) => s.catalog);
  const list = useMemo(() => sharedRooms(Object.values(rooms), agent), [rooms, agent]);
  const lines = install
    ? permissionLines(install.permissions, {
        person: (id) => Object.values(rooms).flatMap((r) => r.members).find((m) => m.userId === id)?.name ?? id,
        group: (id) => rooms[id]?.name ?? "a group",
        agent: (id) => catalog.find((a) => a.id === id)?.name ?? id,
      })
    : null;
  const detail = (r: RoomSummary) => {
    const owner = ownerOf(r, agent, me);
    const whose = owner === me ? "Yours here" : owner ? `${r.members.find((m) => m.userId === owner)?.name ?? "Someone"}'s here` : "Not yours here";
    return `${whose} · ${participation(r.agentModes[agent], r.kind === "agent", owner === me ? "you" : "its owner")}`;
  };
  return (
    <>
      <ProfileSection title="In these conversations">
        <RoomList rooms={list} detail={detail} empty="Not in any conversation yet." />
      </ProfileSection>
      <ProfileSection title="It can">
        <ul className="space-y-0.5 text-[13px] text-ink-2">
          {rec.scopes.map((s) => (
            <li key={s}>· {SCOPE_LABEL[s]}</li>
          ))}
        </ul>
      </ProfileSection>
      {lines && (
        <ProfileSection title="It may reach out for you to">
          <Fact label="People">{lines.people}</Fact>
          <Fact label="Groups">{lines.groups}</Fact>
          <Fact label="Agents">{lines.agents}</Fact>
        </ProfileSection>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={<SlidersHorizontal size={14} />} onClick={closeAnd(() => useUi.getState().go({ type: "store", tab: "mine", agentId: rec.id }))}>
          Name, picture & permissions
        </Button>
        <Button size="sm" variant="ghost" icon={<Eye size={14} />} onClick={closeAnd(() => openPerspective(rec))}>
          See its conversations as it does
        </Button>
      </div>
    </>
  );
}

export function AgentProfile({ agent, room }: { agent: string; room?: RoomSummary }) {
  const rec = agentRecord(agent);
  const me = useSession((s) => s.userId);
  const installed = useAgents((s) => (rec ? Boolean(s.installs[rec.id]) : false));
  const owner = room ? ownerOf(room, agent, me) : installed ? me : null;
  const persona = room ? personaIn(room, agent) : rec ? (useAgents.getState().installs[rec.id]?.persona ?? {}) : {};
  const mine = owner !== null && owner === me;
  const ownerName = owner === me ? "You" : owner ? (room?.members.find((m) => m.userId === owner)?.name ?? owner) : null;
  const rooms = useRooms((s) => s.rooms);
  const shared = useMemo(() => sharedRooms(Object.values(rooms), agent), [rooms, agent]);
  return (
    <div>
      <Fact label="Type">
        {rec ? (
          <button
            type="button"
            onClick={closeAnd(() => useUi.getState().go(mine ? { type: "store", tab: "mine", agentId: rec.id } : { type: "store", agentId: rec.id }))}
            className="inline-flex items-center gap-1 font-medium text-accent-link hover:underline"
            title={mine ? "Your agent's settings" : "Its page in the Agent Store"}
          >
            {rec.name} agent{!mine && <ArrowUpRight size={13} />}
          </button>
        ) : (
          "Agent"
        )}
      </Fact>
      <Fact label="Owner">{ownerName ?? <span className="text-muted">Not recorded here</span>}</Fact>
      {persona.gender && <Fact label="Gender">{GENDER_LABEL[persona.gender]}</Fact>}
      {rec && <Fact label="Made by">{rec.publisher.name}</Fact>}
      {mine && rec ? (
        <YourAgentDetails agent={agent} rec={rec} />
      ) : (
        <ProfileSection title="Conversations you're both in">
          <RoomList rooms={shared} empty="None yet." />
        </ProfileSection>
      )}
    </div>
  );
}
