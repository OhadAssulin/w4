import { ArrowUpRight } from "lucide-react";
import { memo } from "react";
import { NamedIcon } from "@/components/common/Icon";
import type { AppItem } from "@/core/types";
import { useUi } from "@/stores/ui";
import { ItemHeader } from "./ItemHeader";
import { Reactions } from "./Reactions";

export const AppCardView = memo(function AppCardView({ roomId, item, showHeader }: { roomId: string; item: AppItem; showHeader: boolean }) {
  const open = useUi((s) => s.openApp[roomId] === item.id && s.layoutByRoom[roomId] !== "chat");
  const card = item.card;
  const launch = () => useUi.getState().openAppIn(roomId, item.id, card.displayMode === "fullscreen" ? "app" : "split");
  return (
    <div className={`${item.isMine ? "pl-[34px]" : "pr-[16px]"} ${showHeader ? "mt-[18px]" : "mt-1.5"}`}>
      {showHeader && <ItemHeader senderId={item.senderId} name={item.senderName} avatar={item.senderAvatar} isAgent={item.isAgent} isMine={item.isMine} ts={item.ts} />}
      <button
        type="button"
        onClick={launch}
        className={`group flex w-full gap-[13px] rounded-[10px] border bg-lavender-card px-4 pt-4 pb-[15px] text-left transition-colors hover:border-[#bba5d2] ${
          open ? "border-[#bba5d2] shadow-[0_0_0_3px_rgba(113,83,154,0.08)]" : "border-lavender-card-line"
        }`}
      >
        <span className="flex h-[45px] w-[45px] shrink-0 items-center justify-center rounded-[9px] bg-lavender-tile text-accent-icon">
          <NamedIcon name={card.icon} size={22} />
        </span>
        <span className="min-w-0 flex-1 pt-[3px]">
          <span className="block truncate text-[17px] leading-[22px] font-semibold text-[#44334f]">{card.title}</span>
          {card.summary && <span className="mt-[3px] block truncate text-[13px] leading-[18px] text-muted">{card.summary}</span>}
          <span className="mt-[13px] inline-flex items-center gap-1.5 text-[15px] font-semibold text-accent-link group-hover:underline">
            {open ? "Open in panel" : "Open app"} <ArrowUpRight size={15} strokeWidth={2} />
          </span>
        </span>
      </button>
      <Reactions roomId={roomId} eventId={item.id} reactions={item.reactions} own={item.isMine} />
    </div>
  );
});
