// A conversation's background for everyone in it: the `background` of its
// w4.room state (a preset's id or a picture). Members may change w4.room in W4
// rooms, agents included. Someone's own choice for themselves still wins.
import { BACKGROUND_PRESET_IDS, isBackgroundValue, W4 } from "@w4/events";
import type { AgentCore } from "../core.js";

/** A preset id ("dawn"), a picture (mxc://, an https image URL, or its bytes), or null for none. */
export type BackgroundInput = string | null | { picture: Uint8Array | string; contentType?: string };

const MAX_PICTURE_BYTES = 8 * 1024 * 1024;

export class BackgroundError extends Error {}

async function upload(core: AgentCore, bytes: Uint8Array, type: string): Promise<string> {
  if (!type.startsWith("image/")) throw new BackgroundError(`A background must be an image, not ${type}.`);
  if (bytes.byteLength > MAX_PICTURE_BYTES) throw new BackgroundError("That picture is too large for a background (8 MB at most).");
  return core.client.uploadContent(Buffer.from(bytes), type, "background");
}

async function valueOf(core: AgentCore, input: BackgroundInput): Promise<string | null> {
  if (input === null) return null;
  if (typeof input === "string") {
    if (isBackgroundValue(input)) return input;
    throw new BackgroundError(`Unknown background "${input}". Use a picture or one of: ${BACKGROUND_PRESET_IDS.join(", ")}.`);
  }
  const { picture } = input;
  if (typeof picture !== "string") return upload(core, picture, input.contentType ?? "image/jpeg");
  if (picture.startsWith("mxc://")) return valueOf(core, picture);
  if (!/^https:\/\//.test(picture) && !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(picture)) throw new BackgroundError("A picture's address must be https.");
  const res = await fetch(picture, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new BackgroundError(`Couldn't download the picture (${res.status}).`);
  return upload(core, new Uint8Array(await res.arrayBuffer()), input.contentType ?? res.headers.get("content-type") ?? "image/jpeg");
}

/** Pure: the room's w4.room content with this background set (or removed), the rest kept. */
export function withRoomBackground(current: Record<string, unknown> | null, value: string | null): Record<string, unknown> {
  const next: Record<string, unknown> = { kind: "group", ...(current ?? {}) };
  if (value) next.background = value;
  else delete next.background;
  return next;
}

/** Sets the background everyone in the room sees. Resolves with the stored value. */
export async function setRoomBackground(core: AgentCore, roomId: string, input: BackgroundInput): Promise<string | null> {
  const value = await valueOf(core, input);
  const current = (await core.client.getRoomStateEvent(roomId, W4.ROOM, "").catch(() => null)) as Record<string, unknown> | null;
  await core.client.sendStateEvent(roomId, W4.ROOM, "", withRoomBackground(current, value));
  core.log.info("room background", { room: roomId, background: value ? (value.startsWith("mxc://") ? "picture" : value) : "none" });
  return value;
}
