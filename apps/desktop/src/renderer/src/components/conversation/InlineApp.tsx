// An app that lives in the conversation itself, as tall as it needs. The
// button in its header moves it to the side panel (it then leaves the chat:
// an app is in one place at a time).
import { PanelRightOpen } from "lucide-react";
import { AppFrame } from "@/components/apps/AppFrame";
import { IconButton } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import type { AppItem, MemberSummary } from "@/core/types";
import { useRooms } from "@/stores/rooms";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { useReadOnly } from "./read-only";

const NO_MEMBERS: MemberSummary[] = [];

export function InlineApp({ roomId, item, rounded }: { roomId: string; item: AppItem; rounded: string }) {
  const state = useTimeline((s) => s.byRoom[roomId]?.appStates[item.id]);
  const members = useRooms((s) => s.rooms[roomId]?.members) ?? NO_MEMBERS;
  const readOnly = useReadOnly();
  const card = item.card;
  return (
    <div className={`relative overflow-hidden border border-lavender-card-line bg-panel ${rounded}`} aria-label={`${card.title} app`}>
      <div className="flex h-11 items-center gap-2 border-b border-line-soft bg-lavender-card pr-1.5 pl-3.5">
        <NamedIcon name={card.icon} size={15} className="shrink-0 text-accent-icon" />
        <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-ink">{card.title}</span>
        <IconButton label="Open in the side panel" onClick={() => useUi.getState().openAppIn(roomId, item.id)}>
          <PanelRightOpen size={16} strokeWidth={1.7} />
        </IconButton>
      </div>
      <AppFrame roomId={roomId} item={item} state={state} members={members} displayMode="inline" fitContent />
      {readOnly && <div className="absolute inset-x-0 top-11 bottom-0" aria-label="View only" />}
    </div>
  );
}
