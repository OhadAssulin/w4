// A conversation's face in the modern themes: the agent's face for a chat with
// one agent, the person's avatar for a one-to-one chat, a tinted icon for groups.
import { pictureOverride } from "@/core/contacts";
import { agentLook } from "@/core/faces";
import { agentRecord } from "@/core/identity";
import { conversationAgent } from "@/core/room-model";
import { personaIn } from "@/core/ownership";
import { useContacts } from "@/stores/contacts";
import type { RoomSummary } from "@/core/types";
import { AgentAvatar } from "./AgentAvatar";
import { Avatar } from "./Avatar";
import { NamedIcon } from "./Icon";
import { hashTint, tintStyle, type TintName } from "./tints";
import { tileRadius, UNIFORM_TILE, useUniformTiles } from "./tiles";

/** Agents whose emoji has a matching line icon are drawn with it (the W4 look); others show their emoji. */
const EMOJI_ICONS: Record<string, string> = {
  "🧭": "compass",
  "🗓️": "notebook-pen",
  "🛒": "shopping-cart",
  "⚖️": "scale",
  "⚛️": "atom",
  "📌": "pin",
  "⏱️": "timer",
};

export function TintedIcon({ icon, tint, size, square }: { icon: string; tint: TintName; size: number; square?: boolean }) {
  const uniform = useUniformTiles();
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center"
      style={{ ...(uniform ? UNIFORM_TILE : tintStyle(tint)), width: size, height: size, borderRadius: uniform || square ? tileRadius(size) : 9999 }}
    >
      <NamedIcon name={icon} size={Math.round(size * 0.5)} strokeWidth={1.7} />
    </span>
  );
}

export function RoomAvatar({ room, size = 40 }: { room: RoomSummary; size?: number }) {
  useContacts((s) => s.overrides);
  // One-to-one with an agent, or a conversation started with one from the Agent Store: its face (yours for it, if you chose one).
  const agent = conversationAgent(room);
  if (agent) {
    // Every agent is drawn from its own Agent Store listing: its emoji on its colour (or its picture).
    const rec = agentRecord(agent);
    if (agentLook(agent, undefined, personaIn(room, agent)).kind === "image") return <Avatar userId={agent} name={rec?.name ?? ""} isAgent size={size} roomId={room.roomId} />;
    if (pictureOverride(agent) === "emoji" && rec) return <AgentAvatar size={size} color={rec.color} emoji={rec.avatar} />;
    const icon = EMOJI_ICONS[rec?.avatar ?? ""];
    if (icon || !rec?.avatar) return <TintedIcon icon={icon ?? "bot"} tint={hashTint(rec?.id ?? agent)} size={size} />;
    return <AgentAvatar size={size} color={rec.color} emoji={rec.avatar} />;
  }
  if (room.kind === "dm") {
    const other = room.members.find((m) => m.userId === room.dmUserId) ?? room.members[0];
    if (other) return <Avatar userId={other.userId} name={other.name} url={room.avatarUrl ?? other.avatarUrl} size={size} />;
  }
  return <TintedIcon icon={room.icon} tint={hashTint(room.roomId)} size={size} />;
}
