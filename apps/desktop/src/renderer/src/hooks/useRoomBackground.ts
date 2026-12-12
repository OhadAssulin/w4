// A conversation's background, as a style for its chat area: the one you chose
// for yourself, else the one it has for everyone (set by a member or an agent).
import type { CSSProperties } from "react";
import { effectiveBackground, presetById, useBackgrounds, type BackgroundSource } from "@/core/backgrounds";
import { useRooms } from "@/stores/rooms";
import { useMediaUrl } from "./useMedia";

export interface RoomBackground {
  style: CSSProperties | undefined;
  /** Whose it is (for `data-background`), or undefined when there's none. */
  source: BackgroundSource | undefined;
}

export function useRoomBackgroundOf(roomId: string): RoomBackground {
  const mine = useBackgrounds((s) => s.byRoom[roomId]);
  const shared = useRooms((s) => s.rooms[roomId]?.meta?.background);
  const chosen = effectiveBackground(mine, shared);
  const mxc = chosen?.value.startsWith("mxc://") ? chosen.value : null;
  const picture = useMediaUrl(mxc);
  if (!chosen) return { style: undefined, source: undefined };
  if (mxc) {
    // A picture, softened by the theme's background so messages stay easy to read.
    const wash = "color-mix(in srgb, var(--w4-bg) 35%, transparent)";
    return picture
      ? { style: { background: `linear-gradient(${wash}, ${wash}), url("${picture}") center / cover no-repeat` }, source: chosen.source }
      : { style: undefined, source: chosen.source };
  }
  const preset = presetById(chosen.value);
  return preset ? { style: { background: preset.css }, source: chosen.source } : { style: undefined, source: undefined };
}

/** Just the style (the switcher's tab cards). */
export function useRoomBackground(roomId: string): CSSProperties | undefined {
  return useRoomBackgroundOf(roomId).style;
}
