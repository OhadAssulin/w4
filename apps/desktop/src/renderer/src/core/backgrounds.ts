// A background for each conversation, like a chat wallpaper: a colour, a
// gradient, a pattern or your own picture. Yours only, kept in your account
// data (w4.backgrounds) so your Mac, iPhone and Android show the same one.
import { RoomBackgrounds, W4 } from "@w4/events";
import { create } from "zustand";
import { withBackground } from "./background-presets";
import { mx } from "./matrix/client";

export { BACKGROUNDS, presetById, withBackground, type BackgroundPreset } from "./background-presets";

interface BackgroundsState {
  byRoom: RoomBackgrounds;
  set: (byRoom: RoomBackgrounds) => void;
}

export const useBackgrounds = create<BackgroundsState>((set) => ({ byRoom: {}, set: (byRoom) => set({ byRoom }) }));

/** From the account data (engine: on start and when another device changes it). */
export function setBackgrounds(raw: unknown): void {
  const parsed = RoomBackgrounds.safeParse(raw ?? {});
  useBackgrounds.getState().set(parsed.success ? parsed.data : {});
}

/** Saves this conversation's background (null: the theme's own). */
export async function setRoomBackground(roomId: string, value: string | null): Promise<void> {
  const before = useBackgrounds.getState().byRoom;
  const next = withBackground(before, roomId, value);
  useBackgrounds.getState().set(next);
  try {
    await (mx().setAccountData as unknown as (t: string, c: RoomBackgrounds) => Promise<unknown>)(W4.BACKGROUNDS, next);
  } catch (err) {
    useBackgrounds.getState().set(before);
    throw err;
  }
}
