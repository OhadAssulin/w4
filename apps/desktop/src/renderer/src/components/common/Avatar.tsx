import { agentLook, personPicture } from "@/core/faces";
import { agentRecord } from "@/core/identity";
import { personaIn } from "@/core/ownership";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { initials } from "@/core/format";
import { useContacts } from "@/stores/contacts";
import { useMediaUrl } from "@/hooks/useMedia";
import { AgentAvatar } from "./AgentAvatar";
import { hashTint, tintStyle } from "./tints";
import { tileRadius, UNIFORM_TILE, useUniformTiles } from "./tiles";


interface Props {
  userId: string;
  name: string;
  url?: string | null;
  size?: number;
  isAgent?: boolean;
  className?: string;
  /** In this conversation: an agent shows the picture its owner gave it there. */
  roomId?: string;
}

export function Avatar({ userId, name, url, size = 24, isAgent, className = "", roomId }: Props) {
  // Re-render when you rename someone or pick their picture, or an owner changes their agent's.
  useContacts((s) => s.overrides[userId]);
  const owned = useRooms((s) => (isAgent && roomId ? s.rooms[roomId]?.agentOwners[userId] : undefined));
  const recordId = isAgent ? agentRecord(userId)?.id : undefined;
  useAgents((s) => (recordId ? s.installs[recordId]?.persona : undefined));
  const look = isAgent ? agentLook(userId, undefined, owned ? personaIn({ agentOwners: { [userId]: owned } }, userId) : undefined) : null;
  const picture = look ? (look.kind === "image" ? look.url : null) : personPicture(userId, url);
  const src = useMediaUrl(picture, size * 2 > 96 ? 256 : 96);
  const uniform = useUniformTiles();
  if (look) {
    if (look.kind === "image") return <PersonImage src={src} size={size} name={name} className={className} />;
    return <AgentAvatar size={size} color={look.color} emoji={look.emoji} />;
  }
  if (src) return <PersonImage src={src} size={size} name={name} className={className} />;
  const tint = uniform ? UNIFORM_TILE : tintStyle(hashTint(userId));
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-semibold ${uniform ? "" : "rounded-full"} ${className}`}
      style={{ width: size, height: size, ...tint, fontSize: Math.max(10, size * 0.42), ...(uniform ? { borderRadius: tileRadius(size) } : {}) }}
      aria-hidden="true"
    >
      {initials(name).slice(0, size < 28 ? 1 : 2)}
    </span>
  );
}

/** In a sidebar row a picture sits inside the uniform tile, like every other icon there (tiles.ts). */
const INSET = 0.74;

/** A photo: round, or inset on the uniform tile in a sidebar row (the tile's colour around it, whatever the picture's). */
function PersonImage({ src, size, name, className }: { src: string | null; size: number; name: string; className: string }) {
  const uniform = useUniformTiles();
  if (uniform) {
    const inner = Math.round(size * INSET);
    return (
      <span className={`inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size, borderRadius: tileRadius(size), ...UNIFORM_TILE }}>
        {src && <img src={src} alt="" title={name} className="object-cover" style={{ width: inner, height: inner, borderRadius: tileRadius(inner) }} draggable={false} />}
      </span>
    );
  }
  if (!src) return <span className={`inline-block shrink-0 rounded-full bg-line-soft ${className}`} style={{ width: size, height: size }} />;
  return (
    <img
      src={src}
      alt=""
      title={name}
      className={`shrink-0 rounded-full object-cover ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}
