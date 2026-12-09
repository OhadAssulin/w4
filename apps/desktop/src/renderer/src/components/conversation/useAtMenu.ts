// What the @ menu can offer in a room: its members, its apps (wherever they live)
// and its agents' abilities. Agents' listings are kept fresh (core/agent-records).
import { useEffect, useMemo, useRef } from "react";
import { useSavedApps } from "@/components/apps/saved-apps";
import { refreshAgentRecords, REFRESH_MS, useAgentRecords } from "@/core/agent-records";
import { abilityState } from "@w4/events";
import { roomAbilities, roomApps } from "@/core/at-menu-sources";
import { filterAt, flatten, isAbility, isApp, isMember, tokenOf, type AppCandidate, type AtCandidate, type AtGroups } from "@/core/at-menu";
import { appPickLine } from "@/core/at-menu-sources";
import type { MentionQuery } from "@/core/mentions";
import { appsOf } from "@/core/layout/layout-names";
import { mx } from "@/core/matrix/client";
import type { MentionCandidate } from "@/core/mentions";
import type { RoomSummary } from "@/core/types";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";

/** Keeps the listings of the room's agents fresh: at once for one that just joined, then every 10 minutes. */
function useFreshListings(agentIds: string[]): void {
  const known = useRef<Set<string>>(new Set());
  const key = agentIds.join(",");
  useEffect(() => {
    const ids = key ? key.split(",") : [];
    const joined = ids.filter((id) => !known.current.has(id));
    known.current = new Set(ids);
    refreshAgentRecords(joined, true);
    refreshAgentRecords(ids);
    const t = setInterval(() => refreshAgentRecords(ids), REFRESH_MS);
    return () => clearInterval(t);
  }, [key]);
}

export function useAtCandidates(room: RoomSummary): AtGroups {
  const timeline = useTimeline((s) => s.byRoom[room.roomId]);
  const places = useUi((s) => s.appPlaces);
  const sidebarApps = useRooms((s) => s.sidebar.apps);
  const saved = useSavedApps((s) => s.apps);
  const records = useAgentRecords((s) => s.byMxid);
  const catalog = useAgents((s) => s.catalog);
  const agentIds = useMemo(() => room.members.filter((m) => m.isAgent && m.membership === "join").map((m) => m.userId), [room.members]);
  useFreshListings(agentIds);

  const members = useMemo<MentionCandidate[]>(
    () => room.members.filter((m) => m.membership === "join" || m.membership === "invite").map((m) => ({ userId: m.userId, name: m.realName ?? m.name, ...(m.realName ? { label: m.name } : {}), isAgent: m.isAgent })),
    [room.members],
  );
  const apps = useMemo(() => {
    const stored = [
      ...(sidebarApps ?? []).filter((a) => a.roomId === room.roomId).map((a) => ({ eventId: a.eventId, title: a.title, icon: a.icon ?? "app-window" })),
      ...saved.filter((a) => a.roomId === room.roomId).map((a) => ({ eventId: a.appEventId, title: a.title, icon: a.icon })),
    ];
    return roomApps({ apps: timeline ? appsOf(timeline) : [], layout: room.layout, places, stored, members: room.members });
  }, [timeline, room.layout, room.members, room.roomId, places, sidebarApps, saved]);
  const installs = useAgents((s) => s.installs);
  const abilities = useMemo(
    () => roomAbilities(room.members, (mxid) => records[mxid] ?? catalog.find((a) => a.mxid === mxid), (agent, a) => abilityState(a, installs[agent.id]?.abilities?.[a.name])),
    [room.members, records, catalog, installs],
  );
  return useMemo(() => ({ members, apps, abilities }), [members, apps, abilities]);
}

/** A stored copy of an app (a sidebar tab, the library) doesn't say whose it is: its card's sender, read from the room. */
export async function withAgent(roomId: string, app: AppCandidate, members: RoomSummary["members"]): Promise<AppCandidate> {
  if (app.agent) return app;
  const local = mx().getRoom(roomId)?.findEventById(app.eventId)?.getSender();
  const sender = local ?? (await mx().fetchRoomEvent(roomId, app.eventId).then((e) => e.sender as string | undefined).catch(() => undefined));
  if (!sender) return app;
  const member = members.find((m) => m.userId === sender);
  return { ...app, agent: sender, agentName: member?.realName ?? member?.name ?? null, agentLeft: member?.membership !== "join" };
}

const NO_GROUPS: AtGroups = { members: [], apps: [], abilities: [] };

/**
 * The menu's rows for what's being typed after "@" (one ability per message), and
 * the line about who will change a picked app.
 */
export function useAtMatches(room: RoomSummary, text: string, query: MentionQuery | null, picked: AtCandidate[]) {
  const all = useAtCandidates(room);
  const hasAbility = picked.some((c) => isAbility(c) && text.includes(tokenOf(c)));
  const groups = useMemo<AtGroups>(() => (query ? filterAt(all, query.query, { allowAbility: !hasAbility }) : NO_GROUPS), [all, query, hasAbility]);
  const matches = useMemo(() => flatten(groups), [groups]);
  const present = picked.filter((c) => text.includes(tokenOf(c)));
  const addressed = new Set(present.flatMap((c) => (isMember(c) ? [c.userId] : isAbility(c) ? [c.agent] : [])));
  return { groups, matches, appLine: appPickLine(present.filter(isApp), addressed) };
}

/** Remembers a pick; a stored copy of an app learns whose it is (so the message reaches its agent). */
export function remember(picked: { current: AtCandidate[] }, c: AtCandidate, room: RoomSummary): void {
  picked.current.push(c);
  if (isApp(c) && !c.agent)
    void withAgent(room.roomId, c, room.members).then((known) => {
      picked.current = picked.current.map((p) => (p === c ? known : p));
    });
}
