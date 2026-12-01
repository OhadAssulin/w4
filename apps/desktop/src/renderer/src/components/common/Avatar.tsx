import { agentRecord } from "@/core/identity";
import { initials } from "@/core/format";
import { useMediaUrl } from "@/hooks/useMedia";
import { AgentAvatar } from "./AgentAvatar";

const TINTS = ["#f2dfd8", "#e3e9dc", "#dfe4f0", "#efe2ee", "#f1e8d6", "#dcebe8"];
const INKS = ["#8a5546", "#58704a", "#4f5f86", "#7a5577", "#7d6438", "#3f6f66"];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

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
  const i = hash(userId) % TINTS.length;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${className}`}
      style={{ width: size, height: size, background: TINTS[i], color: INKS[i], fontSize: Math.max(10, size * 0.42) }}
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
