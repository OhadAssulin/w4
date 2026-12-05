// Invites, joining, the intro message and the agent's profile.
import type { AgentCore } from "../core.js";
import type { JoinContext } from "../context.js";
import { RoomHandle } from "../room/handle.js";
import { applyPersona, inviteOwner } from "../room/persona.js";
import { isTransientError, sleep, withRetry } from "../util/async.js";
import type { JsonFile } from "../util/json-file.js";
import type { RawEvent } from "../matrix/history.js";
import type { Member, RoomInfo } from "../types.js";

export type InviteDecision = (invite: { roomId: string; inviter: string; isDirect: boolean }) => boolean | Promise<boolean>;
export type JoinHandler = (ctx: JoinContext) => unknown | Promise<unknown>;

interface ProfileOptions {
  name?: string;
  avatar?: string;
}

interface IntroOptions {
  name?: string;
  tagline?: string;
  starterPrompts?: string[];
  intro?: string | false | ((room: RoomInfo) => string | null | Promise<string | null>);
  acceptInvite?: InviteDecision;
}

interface FileState {
  introduced: Record<string, number>;
  avatarSource?: string;
}

/** Pure: the default hello when an agent joins. */
export function defaultIntro(name: string, _tagline: string | undefined, room: Pick<RoomInfo, "isDirect">): string {
  return room.isDirect ? `Hi, I'm ${name}. What can I help you with today?` : `Hi everyone, I'm ${name}. Mention me whenever you'd like a hand.`;
}

async function introText(opts: IntroOptions, name: string, info: RoomInfo): Promise<string | null> {
  if (opts.intro === false) return null;
  if (typeof opts.intro === "string") return opts.intro;
  if (typeof opts.intro === "function") return opts.intro(info);
  return defaultIntro(name, opts.tagline, info);
}

export interface InviteDeps {
  core: AgentCore;
  roomId: string;
  ev: RawEvent;
  options: IntroOptions;
  fileState: JsonFile<FileState>;
  joinHandlers: JoinHandler[];
  makeJoinContext: (info: RoomInfo, inviter: Member | null) => JoinContext;
  onError: (err: unknown, where: string) => void;
}

export async function handleInvite(deps: InviteDeps): Promise<void> {
  const { core, roomId, ev } = deps;
  const inviter = ev.sender;
  const isDirect = ev.content?.is_direct === true;
  const accept = deps.options.acceptInvite ? await deps.options.acceptInvite({ roomId, inviter, isDirect }) : true;
  if (!accept) {
    core.log.info("declined invite", { room: roomId, inviter });
    await core.client.leaveRoom(roomId).catch(() => undefined);
    return;
  }
  await withRetry(() => core.client.joinRoom(roomId), { retryable: isTransientError, attempts: 5 });
  core.rooms.invalidate(roomId);
  core.log.info("joined room", { room: roomId, inviter, direct: isDirect });
  // Give the crypto layer a moment to learn the room's encryption settings.
  await sleep(750);
  // Whoever added it owns it here (if they've added it): their name for it, in this room.
  // Brought in by an agent acting for someone, it's that person's.
  const persona = await applyPersona(core, roomId, await inviteOwner(core, roomId, inviter));
  const info = await core.rooms.info(roomId);
  const inviterMember = info.members.find((m) => m.userId === inviter) ?? null;
  const first = !deps.fileState.value.introduced[roomId];
  deps.fileState.update((d) => {
    d.introduced[roomId] = Date.now();
  });
  const useDefaultIntro = deps.options.intro !== undefined || deps.joinHandlers.length === 0;
  if (first && useDefaultIntro) {
    const text = await introText(deps.options, persona?.name ?? core.displayName, info);
    if (text) {
      const handle = new RoomHandle(core, roomId);
      await handle.reply(text, { suggestions: deps.options.starterPrompts, extra: { "w4.intro": true } });
    }
  }
  for (const h of deps.joinHandlers) {
    try {
      await h(deps.makeJoinContext(info, inviterMember));
    } catch (err) {
      deps.onError(err, "onJoin");
    }
  }
}

/** Keep the Matrix profile in line with the manifest (display name, avatar). */
export async function ensureProfile(core: AgentCore, opts: ProfileOptions, fileState: JsonFile<FileState>): Promise<void> {
  const profile = (await core.client.getUserProfile(core.userId).catch(() => ({}))) as { displayname?: string; avatar_url?: string };
  if (opts.name && profile.displayname !== opts.name) {
    await core.client.setDisplayName(opts.name);
    core.log.info("display name set", { name: opts.name });
  }
  const avatar = opts.avatar;
  if (!avatar || fileState.value.avatarSource === avatar) return;
  let mxc: string | null = null;
  if (avatar.startsWith("mxc://")) mxc = avatar;
  else if (avatar.startsWith("https://") || avatar.startsWith("http://localhost")) {
    const res = await fetch(avatar, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`avatar download failed: ${res.status}`);
    const type = res.headers.get("content-type") ?? "image/png";
    if (!type.startsWith("image/")) throw new Error(`avatar is not an image (${type})`);
    mxc = await core.client.uploadContent(Buffer.from(await res.arrayBuffer()), type, "avatar");
  }
  if (!mxc) return; // emoji avatars are rendered by clients from the registry
  await core.client.setAvatarUrl(mxc);
  fileState.update((d) => {
    d.avatarSource = avatar;
  });
  core.log.info("avatar set");
}

export const INTRO_KEY = "w4.intro";
