// The background you chose for a conversation, as a style for its chat area.
import type { CSSProperties } from "react";
import { presetById, useBackgrounds } from "@/core/backgrounds";
import { useMediaUrl } from "./useMedia";

export function useRoomBackground(roomId: string): CSSProperties | undefined {
  const value = useBackgrounds((s) => s.byRoom[roomId]);
  const mxc = value?.startsWith("mxc://") ? value : null;
  const picture = useMediaUrl(mxc);
  if (mxc) {
    // Your picture, softened by the theme's background so messages stay easy to read.
    return picture
      ? { background: `linear-gradient(color-mix(in srgb, var(--w4-bg) 35%, transparent), color-mix(in srgb, var(--w4-bg) 35%, transparent)), url("${picture}") center / cover no-repeat` }
      : undefined;
  }
  const preset = presetById(value);
  return preset ? { background: preset.css } : undefined;
}
