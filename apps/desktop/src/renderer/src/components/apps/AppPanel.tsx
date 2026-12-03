import { Bookmark, ChevronDown, MessageCircle, Play, X } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import { Menu } from "@/components/common/Menu";
import { useComposerBus } from "@/components/conversation/composer-bus";
import type { AppItem, MessageItem, RoomSummary, RoomTimeline } from "@/core/types";
import { useUi } from "@/stores/ui";
import { AppFrame } from "./AppFrame";
import { useSavedApps } from "./saved-apps";

interface Props {
  room: RoomSummary;
  timeline: RoomTimeline;
  item: AppItem;
  apps: AppItem[];
  fullscreen: boolean;
}

export function AppPanel({ room, timeline, item, apps, fullscreen }: Props) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const saved = useSavedApps((s) => s.apps.some((a) => a.appEventId === item.id));
  const toggleSaved = useSavedApps((s) => s.toggle);
  const toast = useUi((s) => s.toast);
  const card = item.card;
  const comment = () => {
    const asMessage = { ...item, kind: "message", body: card.title, html: null } as unknown as MessageItem;
    useComposerBus.getState().replyTo(room.roomId, asMessage);
    if (fullscreen) useUi.getState().setLayout(room.roomId, "split");
  };
  return (
    <section className="flex h-full min-w-0 flex-1 flex-col bg-panel" aria-label={`${card.title} app`}>
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line-soft pr-[26px] pl-[23px]">
        <NamedIcon name={card.icon} size={16} className="text-muted" />
        <button
          type="button"
          disabled={apps.length < 2}
          onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
          className="flex min-w-0 items-center gap-1 rounded-[6px] text-[15px] font-medium text-ink enabled:hover:text-ink"
        >
          <span className="truncate">{card.title}</span>
          {apps.length > 1 && <ChevronDown size={14} className="text-muted" />}
        </button>
        <span className="flex-1" />
        <IconButton label="Run again" onClick={() => window.dispatchEvent(new CustomEvent("w4:reload-app", { detail: item.id }))}>
          <Play size={17} strokeWidth={1.6} />
        </IconButton>
        <IconButton
          label={saved ? "Remove from library" : "Save to library"}
          className="ml-2.5"
          onClick={() => {
            const on = toggleSaved({ roomId: room.roomId, appEventId: item.id, title: card.title, icon: card.icon });
            toast(on ? "Saved to your library — find it with ⌘K" : "Removed from your library");
          }}
        >
          <Bookmark size={17} strokeWidth={1.6} fill={saved ? "currentColor" : "none"} />
        </IconButton>
        <IconButton label="Comment in chat" className="ml-2.5" onClick={comment}>
          <MessageCircle size={17} strokeWidth={1.6} />
        </IconButton>
        <IconButton label="Close app" className="ml-2.5" onClick={() => useUi.getState().setLayout(room.roomId, "chat")}>
          <X size={18} strokeWidth={1.6} />
        </IconButton>
      </div>
      <AppFrame roomId={room.roomId} item={item} state={timeline.appStates[item.id]} members={room.members} displayMode={fullscreen ? "fullscreen" : "inline"} />
      {anchor && (
        <Menu
          anchor={anchor}
          width={260}
          onClose={() => setAnchor(null)}
          items={apps.map((a) => ({
            label: a.card.title,
            icon: <NamedIcon name={a.card.icon} size={15} />,
            checked: a.id === item.id,
            onSelect: () => useUi.getState().openAppIn(room.roomId, a.id),
          }))}
        />
      )}
    </section>
  );
}
