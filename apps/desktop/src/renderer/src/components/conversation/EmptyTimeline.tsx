import { Lock } from "lucide-react";
import { NamedIcon } from "@/components/common/Icon";
import type { RoomSummary } from "@/core/types";

export function EmptyTimeline({ room }: { room: RoomSummary }) {
  const agent = room.members.find((m) => m.isAgent);
  const line =
    room.kind === "agent" && agent
      ? `Ask ${agent.name} anything. It can compare options, check sources, and build an app you can use together.`
      : room.kind === "dm"
        ? "Say hello. Only the two of you can read this conversation."
        : "Invite people and agents, then start the conversation.";
  return (
    <div className="animate-fade-up flex flex-col items-center px-6 pt-[18vh] text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-[14px] bg-lavender-tile text-accent-icon">
        <NamedIcon name={room.icon} size={26} />
      </span>
      <h2 className="mt-5 text-[19px] font-semibold tracking-[-0.01em] text-ink">{room.name}</h2>
      <p className="mt-2 max-w-[340px] text-[14px] leading-[21px] text-muted">{line}</p>
      <p className="mt-4 flex items-center gap-1.5 text-[12px] text-faint">
        <Lock size={12} /> End-to-end encrypted
      </p>
    </div>
  );
}
