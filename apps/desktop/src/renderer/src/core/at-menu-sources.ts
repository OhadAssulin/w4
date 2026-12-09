// Where the @ menu's apps and abilities come from. Pure (unit tested).
//  - Apps: the loaded conversation's, plus stored copies of this room's apps you
//    put somewhere (your sidebar tabs, your library) that aren't loaded yet.
//  - Abilities: those in the listings of the agents in the room, as they stand for
//    you (switched off: left out; paid and not accepted: with their price).
import { abilityState, layoutAreas, type AbilityState, type AgentAbility, type AgentRecord, type RoomLayout } from "@w4/events";
import { placeOf, type AppPlace } from "./app-tabs";
import type { AbilityCandidate, AppCandidate } from "./at-menu";
import type { AppItem, MemberSummary } from "./types";

export interface StoredApp {
  eventId: string;
  title: string;
  icon: string;
}

export interface AppSources {
  /** The loaded conversation's apps. */
  apps: AppItem[];
  layout: RoomLayout | null;
  /** Your moves (inline / side panel). */
  places: Record<string, AppPlace>;
  /** This room's sidebar app tabs and saved apps (title and icon as stored). */
  stored: StoredApp[];
  members: MemberSummary[];
}

const joined = (members: MemberSummary[], userId: string) => members.some((m) => m.userId === userId && m.membership === "join");

/** The room's apps, newest first, each once. */
export function roomApps(s: AppSources): AppCandidate[] {
  const inLayout = new Set(layoutAreas(s.layout).flatMap((a) => (a.kind === "app" && a.ref ? [a.ref] : [])));
  const loaded = [...s.apps]
    .sort((a, b) => b.ts - a.ts)
    .map(
      (a): AppCandidate => ({
        kind: "app",
        eventId: a.id,
        title: a.card.title,
        icon: a.card.icon,
        agent: a.senderId,
        agentName: a.senderName,
        place: inLayout.has(a.id) ? "layout" : placeOf(a.card, s.places[a.id]),
        agentLeft: !joined(s.members, a.senderId),
        ts: a.ts,
      }),
    );
  const known = new Set(loaded.map((a) => a.eventId));
  const stored: AppCandidate[] = [];
  for (const a of s.stored) {
    if (known.has(a.eventId)) continue;
    known.add(a.eventId);
    stored.push({ kind: "app", eventId: a.eventId, title: a.title, icon: a.icon, agent: null, agentName: null, place: inLayout.has(a.eventId) ? "layout" : (s.places[a.eventId] ?? null), agentLeft: false, ts: 0 });
  }
  return [...loaded, ...stored];
}

/**
 * The abilities of the agents joined to the room, from their listings (`record` finds
 * one by mxid), as they stand for you (`stateOf`: your choices). Ones you switched
 * off are left out; a paid one you haven't accepted comes with its price.
 */
export function roomAbilities(
  members: MemberSummary[],
  record: (mxid: string) => AgentRecord | undefined,
  stateOf: (agent: AgentRecord, ability: AgentAbility) => AbilityState = (_agent, a) => abilityState(a, undefined),
): AbilityCandidate[] {
  return members
    .filter((m) => m.isAgent && m.membership === "join")
    .flatMap((m) => {
      const agent = record(m.userId);
      if (!agent) return [];
      return agent.abilities.flatMap((a): AbilityCandidate[] => {
        const state = stateOf(agent, a);
        if (!state.enabled && !state.needsPurchase) return [];
        return [
          {
            kind: "ability",
            agent: m.userId,
            agentName: m.realName ?? m.name,
            ...(m.realName ? { agentLabel: m.name } : {}),
            name: a.name,
            description: a.description,
            ...(a.hint ? { hint: a.hint } : {}),
            agentId: agent.id,
            ...(state.needsPurchase ? { needsPurchase: true, priceLabel: state.priceLabel } : {}),
          },
        ];
      });
    });
}

/** In the menu: where the app lives for you. */
export function placeLabel(place: AppCandidate["place"]): string {
  if (place === "layout") return "in the layout";
  if (place === "inline") return "in the conversation";
  if (place === "panel") return "in your side panel";
  return "";
}

/**
 * The line over the field for picked apps whose agent isn't addressed otherwise
 * ("Noa made Hotel shortlist and will change it"), or that nobody can change.
 */
export function appPickLine(apps: AppCandidate[], addressed: Set<string>): string | null {
  const a = apps[0];
  if (!a) return null;
  if (a.agentLeft) return `${a.agentName ?? "Its agent"} left, so nobody can change ${a.title}`;
  if (!a.agent || addressed.has(a.agent)) return null;
  return `${a.agentName ?? "Its agent"} made ${a.title} and will change it`;
}
