// A background for each conversation, like a chat wallpaper: a colour, a
// gradient, a pattern or your own picture. Yours, kept in your account data
// (w4.backgrounds) so your Mac, iPhone and Android show the same one; or the
// conversation's, for everyone in it (its w4.room state, set by a member or an
// agent). Yours wins.
import { W4, type RoomBackgrounds } from "@w4/events";
import { create } from "zustand";
import { withBackground } from "./background-presets";
import { writeAccountData } from "./continuity/account-data";
import { mx } from "./matrix/client";
import { parseBackgrounds } from "./matrix/content";
import { sendStateRaw } from "./matrix/raw";

export { BACKGROUNDS, effectiveBackground, presetById, withBackground, type BackgroundPreset, type BackgroundSource } from "./background-presets";

interface BackgroundsState {
  byRoom: RoomBackgrounds;
  set: (byRoom: RoomBackgrounds) => void;
}

export const useBackgrounds = create<BackgroundsState>((set) => ({ byRoom: {}, set: (byRoom) => set({ byRoom }) }));

/** From the account data (engine: on start and when another device changes it). */
export function setBackgrounds(raw: unknown): void {
  useBackgrounds.getState().set(parseBackgrounds(raw));
}

/** Saves this conversation's background (null: the theme's own). */
export async function setRoomBackground(roomId: string, value: string | null): Promise<void> {
  const before = useBackgrounds.getState().byRoom;
  const next = withBackground(before, roomId, value);
  useBackgrounds.getState().set(next);
  try {
    await writeAccountData(mx(), W4.BACKGROUNDS, next);
  } catch (err) {
    useBackgrounds.getState().set(before);
    throw err;
  }
}

/** The background everyone in the conversation sees (its w4.room state; null: none). Needs permission to change w4.room. */
export async function setSharedBackground(roomId: string, value: string | null): Promise<void> {
  const current = (mx().getRoom(roomId)?.currentState.getStateEvents(W4.ROOM, "")?.getContent() ?? {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { kind: "group", ...current };
  if (value) next.background = value;
  else delete next.background;
  await sendStateRaw(roomId, W4.ROOM, next);
}
