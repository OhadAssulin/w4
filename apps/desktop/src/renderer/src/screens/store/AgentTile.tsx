import type { AgentRecord } from "@w4/events";
import { AgentAvatar } from "@/components/common/AgentAvatar";
import { useMediaUrl } from "@/hooks/useMedia";

/** Square avatar tile used on store cards (36px) and the details sheet. */
export function AgentTile({ agent, size = 36 }: { agent: Pick<AgentRecord, "avatar" | "color" | "name">; size?: number }) {
  const isUrl = /^(https?:|mxc:)/.test(agent.avatar);
  const src = useMediaUrl(isUrl ? agent.avatar : null, 96);
  if (isUrl) {
    return src ? (
      <img src={src} alt="" className="shrink-0 rounded-[9px] object-cover" style={{ width: size, height: size }} draggable={false} />
    ) : (
      <span className="skeleton shrink-0 rounded-[9px]" style={{ width: size, height: size }} />
    );
  }
  return <AgentAvatar size={size} color={agent.color} emoji={agent.avatar} rounded="lg" />;
}
