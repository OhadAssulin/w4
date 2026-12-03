import { agentRecord } from "@/core/identity";
import { initials } from "@/core/format";
import { useMediaUrl } from "@/hooks/useMedia";
import { AgentAvatar } from "./AgentAvatar";
import { hashTint, tintStyle } from "./tints";


interface Props {
  userId: string;
  name: string;
  url?: string | null;
  size?: number;
  isAgent?: boolean;
  className?: string;
}

export function Avatar({ userId, name, url, size = 24, isAgent, className = "" }: Props) {
  const src = useMediaUrl(url, size * 2 > 96 ? 256 : 96);
  if (isAgent) {
    const rec = agentRecord(userId);
    const avatar = rec?.avatar;
    if (avatar && /^(https?:|mxc:)/.test(avatar)) return <PersonImage src={src} size={size} name={name} className={className} />;
    return <AgentAvatar size={size} color={rec?.color} emoji={avatar} />;
  }
  if (src) return <PersonImage src={src} size={size} name={name} className={className} />;
  const tint = tintStyle(hashTint(userId));
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${className}`}
      style={{ width: size, height: size, ...tint, fontSize: Math.max(10, size * 0.42) }}
      aria-hidden="true"
    >
      {initials(name).slice(0, size < 28 ? 1 : 2)}
    </span>
  );
}

function PersonImage({ src, size, name, className }: { src: string | null; size: number; name: string; className: string }) {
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
