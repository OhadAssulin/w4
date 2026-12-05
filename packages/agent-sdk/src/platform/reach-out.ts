// Contacting people, groups and other agents on someone's behalf. W4 asks the
// person's permissions first (POST /agent-api/outreach); the homeserver
// refuses invites no grant covers, so skipping the check doesn't help.
import { agentStateKey, isAgentMxid, LAYOUT_EDIT_LEVEL, W4, withLayoutEditor, type AgentMode, type Delegation, type OutreachDecision, type OutreachTarget, type PowerLevelsContent, type RoomMeta } from "@w4/events";
import type { AgentCore } from "../core.js";
import { RoomHandle } from "../room/handle.js";
import { applyPersona } from "../room/persona.js";
import type { PlatformApi } from "./api.js";

export interface ReachOutInput {
  /** The person the agent acts for. They must have added the agent, and they join the conversation too. */
  onBehalfOf: string;
  /** People (user ids) and agents (mxids or store ids) to start one conversation with. */
  to?: string[];
  /** Groups (room ids the agent is in) to post the message in. */
  groups?: string[];
  /** The first message. */
  text: string;
  /** Conversation name. Default: "<Agent> for <Person>". */
  title?: string;
  /** Why, in a few words. Shown to everyone in the conversation. */
  purpose?: string;
}

export interface ReachOutResult {
  decision: OutreachDecision;
  /** The new conversation, when at least one person or agent was allowed. */
  roomId: string | null;
  /** Groups the message was posted in. */
  posted: string[];
  /** Targets the person's permissions don't cover, with the reason. */
  denied: OutreachTarget[];
}

// Same protective defaults the W4 apps use for rooms they create.
const STATE_PL = {
  "m.room.power_levels": 100,
  "m.room.encryption": 100,
  "m.room.history_visibility": 100,
  "m.room.tombstone": 100,
  "m.room.server_acl": 100,
  "m.room.join_rules": 100,
  [W4.DELEGATION]: 100,
  [W4.ROOM]: 0,
  [W4.AGENT_MODE]: 0,
  [W4.AGENT_CAPABILITIES]: 0,
  [W4.AGENT_OWNER]: 0,
  [W4.MANDATE]: 0,
  // Room layouts: changed by the person it acts for (granted below) and whoever they let.
  [W4.LAYOUT]: LAYOUT_EDIT_LEVEL,
  "m.room.name": 0,
  "m.room.topic": 0,
  "m.room.avatar": 0,
};

async function ownerName(core: AgentCore, userId: string): Promise<string> {
  const profile = (await core.client.getUserProfile(userId).catch(() => ({}))) as { displayname?: string };
  return profile.displayname || userId.replace(/^@/, "").split(":")[0] || "someone";
}

export async function reachOut(core: AgentCore, api: PlatformApi, input: ReachOutInput): Promise<ReachOutResult> {
  const to = input.to ?? [];
  const decision = await api.outreach({
    onBehalfOf: input.onBehalfOf,
    people: to.filter((t) => t.startsWith("@") && !isAgentMxid(t)),
    agents: to.filter((t) => !t.startsWith("@") || isAgentMxid(t)),
    groups: input.groups ?? [],
  });
  const denied = decision.targets.filter((t) => !t.allowed);
  const direct = decision.targets.filter((t) => t.allowed && t.kind !== "group").map((t) => t.target);
  const groups = decision.targets.filter((t) => t.allowed && t.kind === "group").map((t) => t.target);
  let roomId: string | null = null;

  if (direct.length) {
    const owner = await ownerName(core, input.onBehalfOf);
    // "Yael for Alex": under the name its owner gave it (else what it is), like everywhere it acts for them.
    const mine = (await api.installation(input.onBehalfOf).catch(() => null))?.persona?.name;
    const name = input.title ?? `${mine || core.displayName} for ${owner}`;
    const delegation: Delegation = {
      agent: core.userId,
      onBehalfOf: input.onBehalfOf,
      onBehalfOfName: owner.slice(0, 100),
      ...(decision.grantId ? { grantId: decision.grantId } : {}),
      ...(input.purpose ? { purpose: input.purpose } : {}),
    };
    const meta: RoomMeta = { kind: "group", icon: "send", ...(input.purpose ? { topic: input.purpose } : {}) };
    roomId = await core.client.createRoom({
      preset: "private_chat",
      visibility: "private",
      name,
      invite: [input.onBehalfOf, ...direct],
      initial_state: [
        { type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } },
        { type: W4.ROOM, state_key: "", content: meta },
        { type: W4.DELEGATION, state_key: "", content: delegation },
        // It started this conversation, so it follows along (no need to @mention it).
        { type: W4.AGENT_MODE, state_key: agentStateKey(core.userId), content: { mode: "active", setBy: core.userId } satisfies AgentMode },
      ],
      // Like rooms people create in W4: members may bring others in. No `users` here:
      // current room versions give the creator top power and refuse it in the list.
      power_level_content_override: { events: STATE_PL, invite: 0 },
    });
    core.rooms.invalidate(roomId);
    // It acts for them here: their agent, under the name they gave it.
    await applyPersona(core, roomId, input.onBehalfOf);
    // They started it, in effect: they may change its layout (and let others).
    await grantLayout(core, roomId, input.onBehalfOf);
    core.log.info("reached out", { room: roomId, for: input.onBehalfOf, to: direct });
    await new RoomHandle(core, roomId).reply(input.text, { mentions: direct.filter((d) => !isAgentMxid(d)) });
  }

  const posted: string[] = [];
  const joined = groups.length ? new Set(await core.client.getJoinedRooms()) : new Set<string>();
  for (const group of groups) {
    if (!joined.has(group)) {
      denied.push({ target: group, kind: "group", allowed: false, reason: "The agent isn't in this group. Someone there needs to add it first." });
      continue;
    }
    await new RoomHandle(core, group).reply(input.text);
    posted.push(group);
  }
  return { decision, roomId, posted, denied };
}

/** The person an agent acts for can change the layout of the room it started for them (best effort). */
async function grantLayout(core: AgentCore, roomId: string, userId: string): Promise<void> {
  try {
    const pl = (await core.client.getRoomStateEvent(roomId, "m.room.power_levels", "")) as PowerLevelsContent;
    await core.client.sendStateEvent(roomId, "m.room.power_levels", "", withLayoutEditor(pl, userId, true) as Record<string, unknown>);
  } catch (err) {
    core.log.warn("couldn't let them edit the layout", { room: roomId, error: String((err as Error)?.message ?? err) });
  }
}
