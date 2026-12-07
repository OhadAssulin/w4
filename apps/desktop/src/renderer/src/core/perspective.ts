// An agent's conversations, as far as you can see them: rooms you share with
// it, including ones it started for you. Pure (unit tested).
import { sharedRooms } from "./ownership";
import type { RoomSummary } from "./types";

const present = (m: { membership: string }) => m.membership === "join" || m.membership === "invite";

/** Rooms the agent is in, most recent first. */
export const agentRooms = (rooms: RoomSummary[], agentMxid: string): RoomSummary[] => sharedRooms(rooms, agentMxid);

/** It started this conversation for you. */
export const startedForMe = (room: RoomSummary, agentMxid: string, me: string | null) =>
  room.delegation?.agent === agentMxid && room.delegation.onBehalfOf === me;

/** Who the agent is talking to there (you, by name, and everyone else). */
export function counterparts(room: RoomSummary, agentMxid: string, myName: string): string {
  const names = [myName, ...room.members.filter((m) => m.userId !== agentMxid && present(m)).map((m) => m.name)];
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}
