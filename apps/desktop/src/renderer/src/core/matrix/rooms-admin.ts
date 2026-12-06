// Creating conversations (always encrypted), inviting, leaving and room state.
import { agentStateKey, LAYOUT_EDIT_LEVEL, W4, type AgentMode, type RoomMeta } from "@w4/events";
import { EventType, Preset, Visibility, type ICreateRoomOpts } from "matrix-js-sdk";
import { isAgent } from "../identity";
import { mx } from "./client";
import { dmRoomFor } from "./engine";
import { claimForProfile } from "../profiles";

// Synapse replaces the default events map, so keep the protective defaults explicit.
const W4_STATE_PL = {
  "m.room.power_levels": 100,
  "m.room.encryption": 100,
  "m.room.history_visibility": 100,
  "m.room.tombstone": 100,
  "m.room.server_acl": 100,
  "m.room.join_rules": 100,
  [W4.ROOM]: 0,
  [W4.AGENT_MODE]: 0,
  [W4.AGENT_CAPABILITIES]: 0,
  // An agent records whose it is here (keyed by its own id, so only it can write its own).
  [W4.AGENT_OWNER]: 0,
  [W4.MANDATE]: 0,
  // The room's layout: its creator, and whoever they let (room layouts, below moderator).
  [W4.LAYOUT]: LAYOUT_EDIT_LEVEL,
  "m.room.name": 0,
  "m.room.topic": 0,
  "m.room.avatar": 0,
  // Calls (MatrixRTC): every member may announce they're in the call.
  "org.matrix.msc3401.call.member": 0,
};

export interface CreateRoomInput {
  name?: string;
  meta: RoomMeta;
  invite: string[];
  direct?: boolean;
}

function sendState(roomId: string, type: string, content: Record<string, unknown>, key = ""): Promise<unknown> {
  return (mx().sendStateEvent as unknown as (r: string, t: string, c: unknown, k: string) => Promise<unknown>)(roomId, type, content, key);
}

/**
 * A conversation with just you and one agent: the agent may arrange its layout
 * (open a website or an app beside the chat) when you ask. Only the layout's
 * level, never admin. Room v12 (Synapse's default): the creator's power is
 * implicit and isn't listed in `users`, so this map holds just the agent.
 */
function layoutEditorsAtStart(invite: string[]): Record<string, number> | null {
  const [only, ...more] = invite;
  return only && more.length === 0 && isAgent(only) ? { [only]: LAYOUT_EDIT_LEVEL } : null;
}

export async function createRoom(input: CreateRoomInput): Promise<string> {
  const client = mx();
  const editors = layoutEditorsAtStart(input.invite);
  const opts: ICreateRoomOpts = {
    visibility: Visibility.Private,
    // Not the "trusted" preset for one-to-one chats: that makes the other side an
    // admin too (an agent included). Only whoever starts a chat may change its
    // layout until they let others (room layouts), except your own agent in your
    // one-to-one with it (layoutEditorsAtStart).
    preset: Preset.PrivateChat,
    is_direct: Boolean(input.direct),
    invite: input.invite,
    ...(input.name ? { name: input.name } : {}),
    initial_state: [
      { type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } },
      { type: W4.ROOM, state_key: "", content: input.meta },
      // Per-agent state uses agentStateKey(): Matrix forbids "@…" keys that aren't the sender.
      ...input.invite.filter(isAgent).map((agent) => ({
        type: W4.AGENT_MODE,
        state_key: agentStateKey(agent),
        content: { mode: input.direct ? "direct" : "mention", setBy: client.getSafeUserId() } satisfies AgentMode,
      })),
    ],
    power_level_content_override: { events: W4_STATE_PL, invite: 0, ...(editors ? { users: editors } : {}) },
  };
  const { room_id } = await client.createRoom(opts);
  if (input.direct && input.invite[0]) await recordDirect(input.invite[0], room_id);
  claimForProfile(room_id);
  return room_id;
}

async function recordDirect(userId: string, roomId: string): Promise<void> {
  const client = mx();
  const direct = { ...((client.getAccountData(EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>) };
  direct[userId] = [...new Set([...(direct[userId] ?? []), roomId])];
  await client.setAccountData(EventType.Direct, direct);
}

/** Opens the existing DM with someone, or creates an encrypted one. */
export async function ensureDm(userId: string): Promise<{ roomId: string; created: boolean }> {
  const existing = dmRoomFor(userId);
  if (existing) return { roomId: existing, created: false };
  const kind = isAgent(userId) ? "agent" : "dm";
  const roomId = await createRoom({ meta: { kind, icon: "message-circle" }, invite: [userId], direct: true });
  return { roomId, created: true };
}

export async function invite(roomId: string, userIds: string[]): Promise<void> {
  const client = mx();
  for (const userId of userIds) {
    await client.invite(roomId, userId);
    if (isAgent(userId)) await setAgentMode(roomId, userId, "mention").catch(() => undefined);
  }
}

export async function join(roomId: string): Promise<void> {
  await mx().joinRoom(roomId);
}

export async function leave(roomId: string): Promise<void> {
  const client = mx();
  await client.leave(roomId);
  await client.forget(roomId).catch(() => undefined);
}

export async function setRoomMeta(roomId: string, meta: RoomMeta): Promise<void> {
  await sendState(roomId, W4.ROOM, meta);
}

export async function renameRoom(roomId: string, name: string): Promise<void> {
  await mx().setRoomName(roomId, name);
}

export async function setAgentMode(roomId: string, agent: string, mode: AgentMode["mode"]): Promise<void> {
  await sendState(roomId, W4.AGENT_MODE, { mode, setBy: mx().getSafeUserId() }, agentStateKey(agent));
}

export async function setAgentCapabilities(roomId: string, agent: string, capabilities: string[]): Promise<void> {
  await sendState(roomId, W4.AGENT_CAPABILITIES, { capabilities, grantedBy: mx().getSafeUserId() }, agentStateKey(agent));
}

export async function loadMembers(roomId: string): Promise<void> {
  await mx().getRoom(roomId)?.loadMembersIfNeeded();
}

export function roomMemberIds(roomId: string): string[] {
  const room = mx().getRoom(roomId);
  return room?.getMembers().filter((m) => m.membership === "join" || m.membership === "invite").map((m) => m.userId) ?? [];
}

export async function removeMember(roomId: string, userId: string): Promise<void> {
  await mx().kick(roomId, userId, "Removed from the conversation");
}

/** Can I change room state (power level ≥ the requirement for this event type)? */
export function canSetState(roomId: string, type: string): boolean {
  const client = mx();
  const room = client.getRoom(roomId);
  return room?.currentState.maySendStateEvent(type, client.getSafeUserId()) ?? false;
}
