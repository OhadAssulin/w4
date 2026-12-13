import { DEFAULT_PERMISSIONS, type AgentPermissions, type AgentRecord } from "@w4/events";
import { Bot, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import { myNameFor, saveAgentPermissions, useMyNameFor } from "@/core/agents";
import { errorMessage } from "@/core/api";
import { isGroupKind } from "@/core/room-model";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";
import { AgentTile } from "../AgentTile";
import { Panel, RadioRow } from "./Panel";
import { PickList, type PickItem } from "./PickList";
import { displayName } from "@/core/contacts";
import { sameJson } from "@/core/continuity/sync-model";
import { useBrand } from "@/core/brand";

function usePickItems(agent: AgentRecord) {
  const friends = useSocial((s) => s.friends);
  const rooms = useRooms((s) => s.rooms);
  const catalog = useAgents((s) => s.catalog);
  const installs = useAgents((s) => s.installs);
  return useMemo(() => {
    const people: PickItem[] = friends.map((f) => ({
      id: f.profile.userId,
      label: displayName(f.profile.userId, f.profile.displayName),
      sub: f.profile.handle ? `@${f.profile.handle}` : undefined,
      icon: <Avatar userId={f.profile.userId} name={f.profile.displayName} url={f.profile.avatarUrl} size={24} />,
    }));
    const groups: PickItem[] = Object.values(rooms)
      .filter((r) => r.membership === "join" && isGroupKind(r.kind))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({
        id: r.roomId,
        label: r.name,
        sub: r.members.some((m) => m.userId === agent.mxid) ? `${myNameFor(agent)} is here` : `${r.members.length + 1} members`,
        icon: <NamedIcon name={r.icon} size={16} className="text-accent-icon" />,
      }));
    // Yours under the names you gave them (and what they are); the rest by what they are.
    const agents: PickItem[] = catalog
      .filter((a) => a.id !== agent.id && a.visibility === "public")
      .map((a) => ({ a, label: installs[a.id] ? myNameFor(a) : a.name }))
      .sort((x, y) => Number(Boolean(installs[y.a.id])) - Number(Boolean(installs[x.a.id])) || x.label.localeCompare(y.label))
      .map(({ a, label }) => ({ id: a.id, label, sub: installs[a.id] ? `Your ${a.name}` : a.publisher.name, icon: <AgentTile agent={a} size={24} /> }));
    return { people, groups, agents };
  }, [friends, rooms, catalog, installs, agent.id, agent.mxid, agent.name]);
}

/** Whom the agent may contact on your behalf: people and groups, and other agents. */
export function PermissionsPanel({ agent }: { agent: AgentRecord }) {
  const saved = useAgents((s) => s.installs[agent.id]?.permissions) ?? DEFAULT_PERMISSIONS;
  const [p, setP] = useState<AgentPermissions>(saved);
  const [busy, setBusy] = useState(false);
  const items = usePickItems(agent);
  useEffect(() => setP(saved), [saved]);
  const dirty = !sameJson(p, saved);
  const n = useMyNameFor(agent);
  const { name: brand } = useBrand();
  const save = async () => {
    setBusy(true);
    try {
      await saveAgentPermissions(agent.id, p);
      useUi.getState().toast(`Saved. ${n} follows these from now on.`, "success");
    } catch (err) {
      useUi.getState().toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      title={`Who ${n} may talk to for you`}
      icon={<Users size={16} />}
      hint={`In conversations you add ${n} to, everyone there can talk with it. These choices are about whom it may contact on its own, for you. ${brand} and the homeserver enforce them: invites they don't cover are refused.`}
    >
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink-2">
            <Users size={14} className="text-accent-icon" /> People
          </legend>
          <div className="grid gap-1.5">
            <RadioRow name={`${agent.id}-people`} value="none" current={p.people.mode} label="No one" hint={`${n} only talks where you add it.`} onChange={(mode) => setP({ ...p, people: { ...p.people, mode } })} />
            <RadioRow name={`${agent.id}-people`} value="selected" current={p.people.mode} label="People I choose" hint={`${n} may start conversations with them for you. You're included.`} onChange={(mode) => setP({ ...p, people: { ...p.people, mode } })} />
            {p.people.mode === "selected" && (
              <PickList label="people" items={items.people} chosen={p.people.allow} empty={`Add friends on ${brand} to choose them here.`} onChange={(allow) => setP({ ...p, people: { ...p.people, allow } })} />
            )}
            <RadioRow name={`${agent.id}-people`} value="contacts" current={p.people.mode} label="Any of my contacts" hint={`Anyone who's your friend on ${brand}.`} onChange={(mode) => setP({ ...p, people: { ...p.people, mode } })} />
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink-2">
            <NamedIcon name="users" size={14} className="text-accent-icon" /> Groups
          </legend>
          <div className="grid gap-1.5">
            <RadioRow name={`${agent.id}-groups`} value="none" current={p.groups.mode} label="No groups" hint={`${n} answers in groups when someone there asks.`} onChange={(mode) => setP({ ...p, groups: { ...p.groups, mode } })} />
            <RadioRow name={`${agent.id}-groups`} value="selected" current={p.groups.mode} label="Groups I choose" hint={`${n} may post in them for you (it must be a member).`} onChange={(mode) => setP({ ...p, groups: { ...p.groups, mode } })} />
            {p.groups.mode === "selected" && (
              <PickList label="groups" items={items.groups} chosen={p.groups.allow} empty="You're not in any groups yet." onChange={(allow) => setP({ ...p, groups: { ...p.groups, allow } })} />
            )}
            <RadioRow name={`${agent.id}-groups`} value="all" current={p.groups.mode} label="Any group we share" onChange={(mode) => setP({ ...p, groups: { ...p.groups, mode } })} />
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink-2">
            <Bot size={14} className="text-accent-icon" /> Other agents
          </legend>
          <div className="grid gap-1.5">
            <RadioRow name={`${agent.id}-agents`} value="none" current={p.agents.mode} label="No other agents" onChange={(mode) => setP({ ...p, agents: { ...p.agents, mode } })} />
            <RadioRow name={`${agent.id}-agents`} value="selected" current={p.agents.mode} label="Agents I choose" hint={`${n} may bring them into a conversation with you, to get things done together.`} onChange={(mode) => setP({ ...p, agents: { ...p.agents, mode } })} />
            {p.agents.mode === "selected" && (
              <PickList label="agents" items={items.agents} chosen={p.agents.allow} empty="No other agents in the store yet." onChange={(allow) => setP({ ...p, agents: { ...p.agents, allow } })} />
            )}
            <RadioRow name={`${agent.id}-agents`} value="any" current={p.agents.mode} label="Any agent" onChange={(mode) => setP({ ...p, agents: { ...p.agents, mode } })} />
          </div>
        </fieldset>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        {dirty && (
          <Button variant="ghost" size="sm" onClick={() => setP(saved)}>
            Discard
          </Button>
        )}
        <Button variant="primary" size="sm" disabled={!dirty} loading={busy} onClick={() => void save()}>
          Save permissions
        </Button>
      </div>
    </Panel>
  );
}
