// Room metadata cache: name, members, directness, the agent's mode and
// capabilities. Built from one /state call per room, invalidated whenever a
// state event arrives in the timeline.
import type { MatrixClient } from "@vector-im/matrix-bot-sdk";
import { AgentCapabilities, AgentMode, W4, agentFromStateKey, isAgentMxid, AgentOwner, creatorsOf, mayEditLayout, RoomLayout, type PowerLevelsContent } from "@w4/events";
import type { Member, RoomInfo } from "../types.js";

interface StateEvent {
  type: string;
  state_key?: string;
  sender?: string;
  content?: Record<string, unknown>;
}

const TTL_MS = 5 * 60_000;

export function localpartOf(userId: string): string {
  return userId.replace(/^@/, "").split(":")[0] ?? userId;
}

/**
 * Per-agent state may be keyed by the agent's mxid ("@agent-x:hs", written by
 * the agent itself) or without the "@" ("agent-x:hs", written by people, since
 * Matrix only lets a user write "@"-prefixed state keys equal to their own id).
 */
function isMine(stateKey: string | undefined, myUserId: string): stateKey is string {
  return stateKey !== undefined && agentFromStateKey(stateKey) === myUserId;
}

/** The people-written form wins over the agent-written one. */
function preferPersonForm(candidate: string, current: string | undefined): boolean {
  return current === undefined || !candidate.startsWith("@") || current.startsWith("@");
}

/** Pure: derive RoomInfo from a room's state events. */
export function roomInfoFromState(roomId: string, myUserId: string, state: StateEvent[]): RoomInfo {
  const members: Member[] = [];
  let name = "";
  let alias = "";
  let isEncrypted = false;
  let mode: RoomInfo["mode"];
  let capabilities: string[] = [];
  let modeKey: string | undefined;
  let capsKey: string | undefined;
  let owner: RoomInfo["owner"];
  let layout: RoomLayout | null = null;
  let pl: PowerLevelsContent | null = null;
  let creators: string[] = [];
  for (const ev of state) {
    const c = ev.content ?? {};
    if (ev.type === "m.room.member" && ev.state_key) {
      const membership = c.membership;
      if (membership !== "join" && membership !== "invite") continue;
      const displayName = typeof c.displayname === "string" && c.displayname ? c.displayname : localpartOf(ev.state_key);
      members.push({ userId: ev.state_key, displayName, isAgent: isAgentMxid(ev.state_key), membership });
    } else if (ev.type === "m.room.name" && typeof c.name === "string") name = c.name;
    else if (ev.type === "m.room.canonical_alias" && typeof c.alias === "string") alias = c.alias;
    else if (ev.type === "m.room.encryption") isEncrypted = true;
    else if (ev.type === W4.AGENT_MODE && isMine(ev.state_key, myUserId)) {
      const parsed = AgentMode.safeParse(c);
      if (parsed.success && preferPersonForm(ev.state_key, modeKey)) [mode, modeKey] = [parsed.data.mode, ev.state_key];
    } else if (ev.type === W4.AGENT_OWNER && ev.state_key === myUserId && ev.sender === myUserId) {
      // Only what this agent wrote about itself.
      const parsed = AgentOwner.safeParse(c);
      if (parsed.success) owner = { userId: parsed.data.owner, name: parsed.data.name, gender: parsed.data.gender, avatarUrl: parsed.data.avatarUrl };
    } else if (ev.type === W4.LAYOUT && ev.state_key === "") {
      const parsed = RoomLayout.safeParse(c);
      layout = parsed.success ? parsed.data : null;
    } else if (ev.type === "m.room.power_levels" && ev.state_key === "") pl = c as PowerLevelsContent;
    else if (ev.type === "m.room.create" && ev.state_key === "") creators = creatorsOf({ sender: ev.sender, content: c });
    else if (ev.type === W4.AGENT_CAPABILITIES && isMine(ev.state_key, myUserId)) {
      const parsed = AgentCapabilities.safeParse(c);
      if (parsed.success && preferPersonForm(ev.state_key, capsKey)) [capabilities, capsKey] = [parsed.data.capabilities, ev.state_key];
    }
  }
  const others = members.filter((m) => m.userId !== myUserId);
  if (!name) name = alias || others.map((m) => m.displayName).slice(0, 4).join(", ") || "Empty room";
  return {
    id: roomId,
    name,
    isDirect: members.length === 2,
    isEncrypted,
    members,
    mode,
    capabilities,
    layout,
    canEditLayout: mayEditLayout(pl, myUserId, creators),
    ...(owner ? { owner } : {}),
  };
}

export class RoomDirectory {
  private cache = new Map<string, { info: RoomInfo; at: number }>();
  private inflight = new Map<string, Promise<RoomInfo>>();

  constructor(
    private readonly client: MatrixClient,
    private readonly myUserId: () => string,
  ) {}

  async info(roomId: string): Promise<RoomInfo> {
    const hit = this.cache.get(roomId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.info;
    const running = this.inflight.get(roomId);
    if (running) return running;
    const load = (async () => {
      const state = (await this.client.getRoomState(roomId)) as StateEvent[];
      const info = roomInfoFromState(roomId, this.myUserId(), state);
      this.cache.set(roomId, { info, at: Date.now() });
      return info;
    })().finally(() => this.inflight.delete(roomId));
    this.inflight.set(roomId, load);
    return load;
  }

  async member(roomId: string, userId: string): Promise<Member> {
    const info = await this.info(roomId);
    return (
      info.members.find((m) => m.userId === userId) ?? {
        userId,
        displayName: localpartOf(userId),
        isAgent: isAgentMxid(userId),
      }
    );
  }

  invalidate(roomId: string): void {
    this.cache.delete(roomId);
  }

  get size(): number {
    return this.cache.size;
  }
}
