import { ArrowUpRight, SquareArrowOutUpRight } from "lucide-react";
import { memo } from "react";
import { NamedIcon } from "@/components/common/Icon";
import { useTheme } from "@/core/theme";
import type { AppItem } from "@/core/types";
import { useUi } from "@/stores/ui";
import { useBubbleContext } from "./bubble-context";
import { ItemHeader } from "./ItemHeader";
import { useMessageSheet } from "./MessageSheet";
import { ReactionPill } from "./reactions/ReactionPill";
import { SenderName } from "./SenderName";

export const AppCardView = memo(function AppCardView({ roomId, item, showHeader }: { roomId: string; item: AppItem; showHeader: boolean }) {
  const open = useUi((s) => s.openApp[roomId] === item.id && s.layoutByRoom[roomId] !== "chat");
  const { modern } = useTheme();
  const { group } = useBubbleContext();
  const card = item.card;
  const launch = () => useUi.getState().openAppIn(roomId, item.id, card.displayMode === "fullscreen" ? "app" : "split");
  const { bind, sheet } = useMessageSheet({
    roomId,
    eventId: item.id,
    reactions: item.reactions,
    own: item.isMine,
    items: [{ label: "Open app", icon: <SquareArrowOutUpRight size={15} />, onSelect: launch }],
    enabled: item.status === "sent",
  });
  const own = item.isMine;
  const outer = modern
    ? `flex flex-col ${own ? "items-end pl-[14%]" : "items-start pr-[14%]"} ${showHeader ? "mt-3" : "mt-1"}`
    : `${own ? "pl-[34px]" : "pr-[16px]"} ${showHeader ? "mt-[18px]" : "mt-1.5"}`;
  return (
    <div className={`${outer} ${item.reactions.length ? "mb-[18px]" : ""}`}>
      {!modern && showHeader && <ItemHeader senderId={item.senderId} name={item.senderName} avatar={item.senderAvatar} isAgent={item.isAgent} isMine={own} ts={item.ts} />}
      {modern && group && showHeader && !own && <SenderName userId={item.senderId} name={item.senderName} isAgent={item.isAgent} />}
      <div {...bind} data-event={item.id} className={`relative ${modern ? "w-[min(420px,100%)]" : "w-full"}`}>
        <button
          type="button"
          onClick={launch}
          className={`group flex w-full gap-[13px] border bg-lavender-card px-4 pt-4 pb-[15px] text-left transition-colors hover:border-lavender-card-line ${
            modern ? "rounded-[18px]" : "rounded-[10px]"
          } ${open ? "border-lavender-card-line shadow-[0_0_0_3px_color-mix(in_srgb,var(--w4-accent)_12%,transparent)]" : "border-lavender-card-line"}`}
        >
          <span className="flex h-[45px] w-[45px] shrink-0 items-center justify-center rounded-[11px] bg-lavender-tile text-accent-icon">
            <NamedIcon name={card.icon} size={22} />
          </span>
          <span className="min-w-0 flex-1 pt-[3px]">
            <span className="block truncate text-[17px] leading-[22px] font-semibold text-ink">{card.title}</span>
            {card.summary && <span className="mt-[3px] block truncate text-[13px] leading-[18px] text-muted">{card.summary}</span>}
            <span className="mt-[13px] inline-flex items-center gap-1.5 text-[15px] font-semibold text-accent-link group-hover:underline">
              Open app <ArrowUpRight size={15} strokeWidth={2} />
            </span>
          </span>
        </button>
        <ReactionPill roomId={roomId} eventId={item.id} reactions={item.reactions} own={own} />
      </div>
      {sheet}
    </div>
  );
});
