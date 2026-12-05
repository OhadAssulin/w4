import { Avatar } from "@/components/common/Avatar";
import { AgentBadge } from "@/components/common/Badge";
import { messageTime } from "@/core/format";
import { useNow } from "@/hooks/useNow";
import { useUi } from "@/stores/ui";

interface Props {
  senderId: string;
  name: string;
  avatar: string | null;
  isAgent: boolean;
  isMine: boolean;
  ts: number;
  /** The conversation (an agent's picture there, and its profile). */
  roomId?: string;
}

export function ItemHeader({ senderId, name, avatar, isAgent, isMine, ts, roomId }: Props) {
  const now = useNow(30_000);
  return (
    <div className="mb-[7px] flex h-6 items-center gap-2">
      <button
        type="button"
        onClick={() => useUi.getState().set({ modal: { type: "member", userId: senderId, roomId } })}
        aria-label={`${isMine ? "Your" : `${name}'s`} profile`}
        className="flex items-center gap-2 hover:underline"
      >
        <Avatar userId={senderId} name={name} url={avatar} size={24} isAgent={isAgent} roomId={roomId} />
        <span className="text-[13px] font-semibold text-ink-2">{isMine ? "You" : name}</span>
      </button>
      {isAgent && <AgentBadge />}
      <span className="flex-1" />
      <time className="text-[13px] text-muted" dateTime={new Date(ts).toISOString()} title={new Date(ts).toLocaleString()}>
        {messageTime(ts, now)}
      </time>
    </div>
  );
}
