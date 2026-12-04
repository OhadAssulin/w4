import type { AgentRecord } from "@w4/events";
import { AgentAvatar } from "@/components/common/AgentAvatar";
import { agentLook } from "@/core/faces";
import { useMediaUrl } from "@/hooks/useMedia";
import { useContacts } from "@/stores/contacts";

type TileAgent = Pick<AgentRecord, "avatar" | "color" | "name"> & Partial<Pick<AgentRecord, "mxid" | "pictures">>;

/** Square avatar tile used on store cards (36px) and the details sheet: the picture you chose, else the agent's. */
export function AgentTile({ agent, size = 36 }: { agent: TileAgent; size?: number }) {
  useContacts((s) => (agent.mxid ? s.overrides[agent.mxid] : undefined));
  const look = agentLook(agent.mxid, agent);
  const src = useMediaUrl(look.kind === "image" ? look.url : null, size > 48 ? 256 : 96);
  if (look.kind === "image") {
    return src ? (
      <img src={src} alt="" className="shrink-0 rounded-[9px] object-cover" style={{ width: size, height: size }} draggable={false} />
    ) : (
      <span className="skeleton shrink-0 rounded-[9px]" style={{ width: size, height: size }} />
    );
  }
  return <AgentAvatar size={size} color={look.color} emoji={look.emoji} rounded="lg" />;
}
