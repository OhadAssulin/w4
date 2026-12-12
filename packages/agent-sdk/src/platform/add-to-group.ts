// Adding people (and agents) to a group the agent is in, for someone in it.
// Same permissions as reachOut: W4 asks the person's "who may it contact"
// settings first, and the homeserver refuses invites no grant covers. People
// whose contact asked join straight away (unless they turned that off).
import { isAgentMxid, type OutreachTarget } from "@w4/events";
import type { AgentCore } from "../core.js";
import type { PlatformApi } from "./api.js";
import { errorText } from "../log.js";

export interface AddToGroupInput {
  /** The person the agent acts for. They must be in the group and have added the agent. */
  onBehalfOf: string;
  /** The group (a room the agent is in). */
  roomId: string;
  /** People (user ids) and agents (mxids or store ids) to add. */
  people: string[];
}

export interface AddToGroupResult {
  /** Invited now. */
  added: string[];
  /** Not added, with the reason (permissions, already there, the homeserver refused). */
  denied: OutreachTarget[];
}

async function membership(core: AgentCore, roomId: string, userId: string): Promise<string | null> {
  const ev = (await core.client.getRoomStateEvent(roomId, "m.room.member", userId).catch(() => null)) as { membership?: string } | null;
  return ev?.membership ?? null;
}

export async function addToGroup(core: AgentCore, api: PlatformApi, input: AddToGroupInput): Promise<AddToGroupResult> {
  const refuse = (reason: string): AddToGroupResult => ({ added: [], denied: input.people.map((target) => ({ target, kind: "person", allowed: false, reason })) });
  if (!(await core.client.getJoinedRooms()).includes(input.roomId)) return refuse("The agent isn't in this group.");
  if ((await membership(core, input.roomId, input.onBehalfOf)) !== "join") return refuse("The person it acts for isn't in this group.");
  const denied: OutreachTarget[] = [];
  const wanted: string[] = [];
  for (const target of new Set(input.people)) {
    const now = target.startsWith("@") ? await membership(core, input.roomId, target) : null;
    if (now === "join" || now === "invite") denied.push({ target, kind: isAgentMxid(target) ? "agent" : "person", allowed: false, reason: "Already in the group." });
    else wanted.push(target);
  }
  if (!wanted.length) return { added: [], denied };
  const decision = await api.outreach({
    onBehalfOf: input.onBehalfOf,
    people: wanted.filter((t) => t.startsWith("@") && !isAgentMxid(t)),
    agents: wanted.filter((t) => !t.startsWith("@") || isAgentMxid(t)),
    groups: [],
  });
  const profile = (await core.client.getUserProfile(input.onBehalfOf).catch(() => ({}))) as { displayname?: string };
  const reason = `${core.displayName} added you for ${profile.displayname || "someone in the group"}`;
  const added: string[] = [];
  const path = `/_matrix/client/v3/rooms/${encodeURIComponent(input.roomId)}/invite`;
  for (const t of decision.targets) {
    if (!t.allowed) {
      denied.push(t);
      continue;
    }
    try {
      await core.client.doRequest("POST", path, null, { user_id: t.target, reason });
      added.push(t.target);
    } catch (err) {
      denied.push({ ...t, allowed: false, reason: `The homeserver refused: ${errorText(err)}` });
    }
  }
  core.rooms.invalidate(input.roomId);
  core.log.info("added to group", { room: input.roomId, for: input.onBehalfOf, added, denied: denied.length });
  return { added, denied };
}
