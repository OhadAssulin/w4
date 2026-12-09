// An app that lives in the conversation itself, as tall as it needs. The
// buttons in its header make it a sidebar tab, and move it to the side panel
// (it then leaves the chat: an app is in one place at a time).
import { LayoutDashboard, PanelLeft, PanelRightOpen } from "lucide-react";
import { toggleAppTab, useInSidebar } from "@/components/sidebar/app-tab-actions";
import { AppChangedBar } from "@/components/apps/AppChanged";
import { AppFrame } from "@/components/apps/AppFrame";
import { IconButton } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import type { AppItem, MemberSummary } from "@/core/types";
import { useRooms } from "@/stores/rooms";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { useReadOnly } from "./read-only";

const NO_MEMBERS: MemberSummary[] = [];

/** `onAddToLayout`: a room with a layout (no side panel); null there when you can't change it. */
export function InlineApp({ roomId, item, rounded, onAddToLayout }: { roomId: string; item: AppItem; rounded: string; onAddToLayout?: (() => void) | null }) {
  const state = useTimeline((s) => s.byRoom[roomId]?.appStates[item.id]);
  const members = useRooms((s) => s.rooms[roomId]?.members) ?? NO_MEMBERS;
  const readOnly = useReadOnly();
  const inSidebar = useInSidebar(item.id);
  const card = item.card;
  return (
    <div className={`relative overflow-hidden border border-lavender-card-line bg-panel ${rounded}`} aria-label={`${card.title} app`}>
      <div className="flex h-11 items-center gap-2 border-b border-line-soft bg-lavender-card pr-1.5 pl-3.5">
        <NamedIcon name={card.icon} size={15} className="shrink-0 text-accent-icon" />
        <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-ink">{card.title}</span>
        {!readOnly && (
          <IconButton label={inSidebar ? "Remove from sidebar" : "Add to sidebar"} active={inSidebar} onClick={() => toggleAppTab(roomId, item)}>
            <PanelLeft size={16} strokeWidth={1.7} />
          </IconButton>
        )}
        {onAddToLayout === undefined ? (
          <IconButton label="Open in the side panel" onClick={() => useUi.getState().openAppIn(roomId, item.id)}>
            <PanelRightOpen size={16} strokeWidth={1.7} />
          </IconButton>
        ) : (
          onAddToLayout && (
            <IconButton label="Add to the layout" onClick={onAddToLayout}>
              <LayoutDashboard size={16} strokeWidth={1.7} />
            </IconButton>
          )
        )}
      </div>
      <AppChangedBar roomId={roomId} item={item} />
      <AppFrame roomId={roomId} item={item} state={state} members={members} displayMode="inline" fitContent />
      {readOnly && <div className="absolute inset-x-0 top-11 bottom-0" aria-label="View only" />}
    </div>
  );
}
