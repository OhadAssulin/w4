// The background you chose for a conversation, as a style for its chat area.
import { useEffect, useState, type CSSProperties } from "react";
import { presetById, useBackgrounds } from "@/core/backgrounds";
import { mediaUrl } from "@/core/matrix/media";

export function useRoomBackground(roomId: string): CSSProperties | undefined {
  const value = useBackgrounds((s) => s.byRoom[roomId]);
  const [picture, setPicture] = useState<string | null>(null);
  const mxc = value?.startsWith("mxc://") ? value : null;
  useEffect(() => {
    let live = true;
    setPicture(null);
    if (mxc) void mediaUrl(mxc).then((url) => live && setPicture(url));
    return () => {
      live = false;
    };
  }, [mxc]);
  if (mxc) {
    // Your picture, softened by the theme's background so messages stay easy to read.
    return picture
      ? { background: `linear-gradient(color-mix(in srgb, var(--w4-bg) 35%, transparent), color-mix(in srgb, var(--w4-bg) 35%, transparent)), url("${picture}") center / cover no-repeat` }
      : undefined;
  }
  const preset = presetById(value);
  return preset ? { background: preset.css } : undefined;
}
