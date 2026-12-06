// A background for each conversation, like a chat wallpaper: a colour, a
// gradient, a pattern or your own picture. Yours only, kept in your account
// data (w4.backgrounds) so your Mac, iPhone and Android show the same one.
import { W4, type RoomBackgrounds } from "@w4/events";
import { create } from "zustand";
import { withBackground } from "./background-presets";
import { writeAccountData } from "./continuity/account-data";
import { mx } from "./matrix/client";
import { parseBackgrounds } from "./matrix/content";

export { BACKGROUNDS, presetById, withBackground, type BackgroundPreset } from "./background-presets";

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
