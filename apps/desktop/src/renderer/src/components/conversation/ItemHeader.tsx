import { Avatar } from "@/components/common/Avatar";
import { AgentBadge } from "@/components/common/Badge";
import { messageTime } from "@/core/format";
import { useNow } from "@/hooks/useNow";

interface Props {
  senderId: string;
  name: string;
  avatar: string | null;
  isAgent: boolean;
  isMine: boolean;
  ts: number;
}

export function ItemHeader({ senderId, name, avatar, isAgent, isMine, ts }: Props) {
  const now = useNow(30_000);
  return (
    <div className="mb-[7px] flex h-6 items-center gap-2">
      <Avatar userId={senderId} name={name} url={avatar} size={24} isAgent={isAgent} />
      <span className="text-[13px] font-semibold text-ink-2">{isMine ? "You" : name}</span>
      {isAgent && <AgentBadge />}
      <span className="flex-1" />
      <time className="text-[13px] text-muted" dateTime={new Date(ts).toISOString()} title={new Date(ts).toLocaleString()}>
        {messageTime(ts, now)}
      </time>
    </div>
  );
}
