// A conversation's face in the modern themes: a tinted circle with an icon for
// agents and groups, the person's avatar for a one-to-one chat.
import { agentRecord, isAgent } from "@/core/identity";
import type { RoomSummary } from "@/core/types";
import { Avatar } from "./Avatar";
import { NamedIcon } from "./Icon";
import { hashTint, tintStyle, type TintName } from "./tints";

/** First-party agents draw an icon that matches their emoji. */
const AGENT_ICONS: Record<string, string> = {
  "🧭": "compass",
  "🗓️": "notebook-pen",
  "🛒": "shopping-cart",
  "⚖️": "scale",
  "⚛️": "atom",
  "📌": "pin",
  "⏱️": "timer",
};
const AGENT_TINTS: Record<string, TintName> = { scout: "sage", glory: "peach", cartwise: "olive", counsel: "lilac", relay: "rose", tempo: "teal" };

function agentFace(mxid: string): { icon: string; tint: TintName } {
  const rec = agentRecord(mxid);
  const id = rec?.id ?? mxid.replace(/^@(agent-)?/, "").split(":")[0] ?? mxid;
  return { icon: AGENT_ICONS[rec?.avatar ?? ""] ?? "bot", tint: AGENT_TINTS[id] ?? hashTint(id) };
}

export function TintedIcon({ icon, tint, size, square }: { icon: string; tint: TintName; size: number; square?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center"
      style={{ ...tintStyle(tint), width: size, height: size, borderRadius: square ? Math.round(size * 0.28) : 9999 }}
    >
      <NamedIcon name={icon} size={Math.round(size * 0.5)} strokeWidth={1.7} />
    </span>
  );
}

export function RoomAvatar({ room, size = 40 }: { room: RoomSummary; size?: number }) {
  const agent = room.kind === "agent" ? (room.dmUserId ?? room.members.find((m) => isAgent(m.userId))?.userId) : undefined;
  if (agent) {
    const face = agentFace(agent);
    return <TintedIcon icon={face.icon} tint={face.tint} size={size} />;
  }
  if (room.kind === "dm") {
    const other = room.members.find((m) => m.userId === room.dmUserId) ?? room.members[0];
    if (other) return <Avatar userId={other.userId} name={other.name} url={room.avatarUrl ?? other.avatarUrl} size={size} />;
  }
  return <TintedIcon icon={room.icon} tint={hashTint(room.roomId)} size={size} />;
}
