// Whose agent is whose, and what they call it. Pure (unit tested).
// An agent belongs to whoever added it to a conversation (and has it
// installed); that person gives it a name, gender and picture, which everyone
// there sees ("Leo · Ohad's Artist").
import type { AgentGender, AgentMode, AgentPermissions, AgentPersona } from "@w4/events";
import type { RoomSummary } from "./types";

type RoomLike = Pick<RoomSummary, "agentOwners" | "dmUserId" | "kind" | "delegation">;

/** Who owns `agent` in this conversation (null: nobody we know of). */
export function ownerOf(room: RoomLike, agent: string, me: string | null): string | null {
  const recorded = room.agentOwners?.[agent]?.owner;
  if (recorded) return recorded;
  // Your 1:1 with it: yours. A conversation it started for someone: theirs.
  if (room.kind === "agent" && room.dmUserId === agent) return me;
  if (room.delegation?.agent === agent) return room.delegation.onBehalfOf;
  return null;
}

/** The name, gender and picture its owner gave it here. */
export function personaIn(room: Pick<RoomSummary, "agentOwners">, agent: string): AgentPersona {
  const o = room.agentOwners?.[agent];
  return o ? { ...(o.name ? { name: o.name } : {}), ...(o.gender ? { gender: o.gender } : {}), ...(o.avatarUrl ? { avatarUrl: o.avatarUrl } : {}) } : {};
}

export const GENDER_LABEL: Record<AgentGender, string> = { male: "Male", female: "Female", nonbinary: "Non-binary" };

/** Conversations you're in with someone (or something), newest first. */
export function sharedRooms<T extends Pick<RoomSummary, "roomId" | "members" | "membership" | "lastTs">>(rooms: T[], userId: string): T[] {
  return rooms
    .filter((r) => r.membership === "join" && r.members.some((m) => m.userId === userId && (m.membership === "join" || m.membership === "invite")))
    .sort((a, b) => b.lastTs - a.lastTs);
}

/** How an agent takes part in one conversation, in a few words. */
export function participation(mode: AgentMode["mode"] | undefined, direct: boolean, ownerName: string): string {
  if (direct || mode === "direct") return "Reads and answers everything (one-to-one)";
  if (mode === "active") return "Reads everything, joins in when useful";
  if (mode === "owner") return `Reads and answers only ${ownerName}`;
  return "Answers when mentioned";
}

export interface PermissionLines {
  people: string;
  groups: string;
  agents: string;
}

/** Whom it may reach out to for its owner (the install's permissions), in words. */
export function permissionLines(p: AgentPermissions, names: { person: (id: string) => string; group: (id: string) => string; agent: (id: string) => string }): PermissionLines {
  const list = (ids: string[], name: (id: string) => string) => (ids.length ? ids.map(name).join(", ") : "nobody yet");
  return {
    people: p.people.mode === "contacts" ? "Anyone in your contacts" : p.people.mode === "selected" ? list(p.people.allow, names.person) : "Nobody (only where you add it)",
    groups: p.groups.mode === "all" ? "Any group you're in" : p.groups.mode === "selected" ? list(p.groups.allow, names.group) : "None",
    agents: p.agents.mode === "any" ? "Any agent" : p.agents.mode === "selected" ? list(p.agents.allow, names.agent) : "None",
  };
}
