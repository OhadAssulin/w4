// Whose agent this is in a room, and what they call it. The person who added
// the agent (and has it installed) owns it there; the name, gender and picture
// they chose are published in the room: as the agent's own display name and
// avatar there (Matrix per-room profile) and in w4.agent.owner, which W4 shows
// as "Leo · Ohad's Artist". Only the agent writes about itself, so no one else
// can claim it.
import { agentIdFromMxid, isAgentMxid, W4, type AgentInstallation, type AgentOwner, type Delegation } from "@w4/events";
import type { AgentCore } from "../core.js";
import { isTransientError, withRetry } from "../util/async.js";

export interface AppliedPersona {
  /** What it's called here. */
  name: string;
  owner: string;
}

/** Pure: the w4.agent.owner content for an owner's persona. */
export function ownerState(owner: string, persona: AgentInstallation["persona"], agentId: string | null): AgentOwner {
  return {
    owner,
    ...(agentId ? { agentId } : {}),
    ...(persona.name ? { name: persona.name } : {}),
    ...(persona.gender ? { gender: persona.gender } : {}),
    ...(persona.avatarUrl ? { avatarUrl: persona.avatarUrl } : {}),
  };
}

/**
 * Pure: whom it works for in a room it was invited to. Whoever invited it, unless
 * that's another agent that started the room for someone (w4.delegation): then
 * that person ("bring in Noa" from Alex's Yael makes it Alex's Noa).
 */
export function ownerFromInvite(inviter: string, delegation: Partial<Delegation> | null): string {
  if (!isAgentMxid(inviter) || delegation?.agent !== inviter || typeof delegation.onBehalfOf !== "string") return inviter;
  return delegation.onBehalfOf;
}

/** ownerFromInvite, reading the room's delegation. */
export async function inviteOwner(core: AgentCore, roomId: string, inviter: string): Promise<string> {
  if (!isAgentMxid(inviter)) return inviter;
  const delegation = (await core.client.getRoomStateEvent(roomId, W4.DELEGATION, "").catch(() => null)) as Partial<Delegation> | null;
  return ownerFromInvite(inviter, delegation);
}

/**
 * Publishes `owner`'s name, gender and picture for this agent in the room.
 * Null when they haven't added it (then it's nobody's here, and keeps its type name).
 */
export async function applyPersona(core: AgentCore, roomId: string, owner: string): Promise<AppliedPersona | null> {
  // Never in the way of joining or answering: if it can't be applied, the agent keeps its type name.
  try {
    return await publish(core, roomId, owner);
  } catch (err) {
    core.log?.warn("persona not applied", { room: roomId, error: String((err as Error)?.message ?? err) });
    return null;
  }
}

async function publish(core: AgentCore, roomId: string, owner: string): Promise<AppliedPersona | null> {
  const install = await core.platform.installation(owner, { fresh: true }).catch(() => null);
  if (!install) return null;
  const persona = install.persona ?? {};
  const name = persona.name || core.displayName;
  const client = core.client;
  // This agent's name (and picture, when it's Matrix media) in this room only.
  const member = (await client.getRoomStateEvent(roomId, "m.room.member", core.userId).catch(() => null)) as Record<string, unknown> | null;
  const avatar = persona.avatarUrl?.startsWith("mxc://") ? persona.avatarUrl : (member?.avatar_url as string | undefined);
  if (member && (member.displayname !== name || member.avatar_url !== avatar)) {
    await client
      .sendStateEvent(roomId, "m.room.member", core.userId, { ...member, membership: "join", displayname: name, ...(avatar ? { avatar_url: avatar } : {}) })
      .catch((err: unknown) => core.log.warn("couldn't set my name here", { room: roomId, error: String((err as Error)?.message ?? err) }));
  }
  // Rooms made before owners existed may not let agents write this: the name above still shows.
  await client
    .sendStateEvent(roomId, W4.AGENT_OWNER, core.userId, ownerState(owner, persona, agentIdFromMxid(core.userId)))
    .catch((err: unknown) => core.log.debug("couldn't record my owner here", { room: roomId, error: String((err as Error)?.message ?? err) }));
  core.rooms.invalidate(roomId);
  core.log.info("persona applied", { room: roomId, name });
  return { name, owner };
}

/**
 * Its name in every room it's in: its owner's name for it there (w4.agent.owner),
 * else its own. Run after its own name changes: the server then writes the new
 * one into every room, over the names owners gave it, and rooms joined before
 * it had a name of its own still use its type.
 */
export async function syncRoomNames(core: AgentCore): Promise<number> {
  const rooms = await core.client.getJoinedRooms().catch(() => [] as string[]);
  let renamed = 0;
  for (const roomId of rooms) {
    const [member, owner] = (await Promise.all([
      core.client.getRoomStateEvent(roomId, "m.room.member", core.userId).catch(() => null),
      core.client.getRoomStateEvent(roomId, W4.AGENT_OWNER, core.userId).catch(() => null),
    ])) as [Record<string, unknown> | null, Partial<AgentOwner> | null];
    if (!member) continue;
    const name = owner?.name || core.displayName;
    if (member.displayname === name) continue;
    try {
      // Many rooms at once can hit the server's rate limit: wait as long as it asks.
      await withRetry(() => core.client.sendStateEvent(roomId, "m.room.member", core.userId, { ...member, membership: "join", displayname: name }), {
        retryable: isTransientError,
        attempts: 6,
        baseMs: 1000,
      });
      core.rooms.invalidate(roomId);
      renamed++;
    } catch (err) {
      core.log.warn("couldn't set my name here", { room: roomId, error: String((err as Error)?.message ?? err) });
    }
  }
  core.log.info("names in rooms checked", { rooms: rooms.length, renamed });
  return renamed;
}
