// The W4 agent face: a friendly robot on a soft tile, tinted per agent (in a
// sidebar row: on the uniform tile, see tiles.ts).
import { tileRadius, UNIFORM_TILE, useUniformTiles } from "./tiles";

interface Props {
  size?: number;
  color?: string;
  emoji?: string;
  rounded?: "full" | "lg";
}

const DEFAULT_TINT = "#ebe3f1";

export function AgentAvatar({ size = 24, color, emoji, rounded = "full" }: Props) {
  const uniform = useUniformTiles();
  const tint = uniform ? UNIFORM_TILE.background : color || DEFAULT_TINT;
  const radius = uniform ? `${tileRadius(size)}px` : rounded === "full" ? "9999px" : `${Math.round(size * 0.22)}px`;
  if (emoji && emoji !== "🤖" && !/^(https?:|mxc:)/.test(emoji)) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size, background: tint, borderRadius: radius, fontSize: size * 0.56 }}
        aria-hidden="true"
      >
        {emoji}
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0" style={{ width: size, height: size, background: tint, borderRadius: radius }} aria-hidden="true">
      <svg viewBox="0 0 32 32" width={size} height={size}>
        <line x1="16" y1="5.5" x2="16" y2="9" stroke="#6f5a86" strokeWidth="1.4" />
        <circle cx="16" cy="4.6" r="1.7" fill="#8d77a3" />
        <rect x="5" y="13" width="3.2" height="7" rx="1.6" fill="#7d6894" />
        <rect x="23.8" y="13" width="3.2" height="7" rx="1.6" fill="#7d6894" />
        <rect x="7.5" y="9" width="17" height="15" rx="6" fill="#fbf8fd" stroke="#6f5a86" strokeWidth="1.4" />
        <circle cx="13" cy="16.6" r="1.6" fill="#3a3045" />
        <circle cx="19" cy="16.6" r="1.6" fill="#3a3045" />
      </svg>
    </span>
  );
}
