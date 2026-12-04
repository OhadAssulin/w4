// The side panel: the conversation's apps as tabs, the one showing in full.
// Every open tab stays loaded (hidden when not showing), so switching keeps
// each app where you left it.
import { Bookmark, MessageCircle, PanelRightClose, Play, X } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { useComposerBus } from "@/components/conversation/composer-bus";
import { revealInTimeline } from "@/components/conversation/reveal";
import { usePhone } from "@/hooks/usePhone";
import type { AppItem, MessageItem, RoomSummary, RoomTimeline } from "@/core/types";
import { useUi } from "@/stores/ui";
import { AppFrame } from "./AppFrame";
import { AppTabs } from "./AppTabs";
import { useSavedApps } from "./saved-apps";

interface Props {
  room: RoomSummary;
  timeline: RoomTimeline;
  /** The tab showing. */
  item: AppItem;
  tabs: AppItem[];
  /** Every app in the conversation. */
  apps: AppItem[];
  fullscreen: boolean;
}

export function AppPanel({ room, timeline, item, tabs, apps, fullscreen }: Props) {
  const saved = useSavedApps((s) => s.apps.some((a) => a.appEventId === item.id));
  const toggleSaved = useSavedApps((s) => s.toggle);
  const toast = useUi((s) => s.toast);
  const phone = usePhone();
  const card = item.card;
  const comment = () => {
    const asMessage = { ...item, kind: "message", body: card.title, html: null } as unknown as MessageItem;
    useComposerBus.getState().replyTo(room.roomId, asMessage);
    if (fullscreen) useUi.getState().setLayout(room.roomId, "split");
  };
  const showInline = () => {
    useUi.getState().moveAppInline(room.roomId, item.id);
    revealInTimeline(room.roomId, item.id);
  };
  return (
    <section className="flex h-full min-w-0 flex-1 flex-col bg-panel" aria-label={`${card.title} app`}>
      <div className={`flex h-12 shrink-0 items-center gap-2 border-b border-line-soft pl-[14px] ${phone ? "pr-3" : "pr-[26px]"}`}>
        <AppTabs roomId={room.roomId} tabs={tabs} active={item} apps={apps} />
        <IconButton label="Show in the conversation" onClick={showInline}>
          <PanelRightClose size={17} strokeWidth={1.6} />
        </IconButton>
        {/* A phone needs the room for tabs. */}
        {!phone && (
          <IconButton label="Run again" className="ml-1.5" onClick={() => window.dispatchEvent(new CustomEvent("w4:reload-app", { detail: item.id }))}>
            <Play size={17} strokeWidth={1.6} />
          </IconButton>
        )}
        <IconButton
          label={saved ? "Remove from library" : "Save to library"}
          className="ml-1.5"
          onClick={() => {
            const on = toggleSaved({ roomId: room.roomId, appEventId: item.id, title: card.title, icon: card.icon });
            toast(on ? "Saved to your library — find it with ⌘K" : "Removed from your library");
          }}
        >
          <Bookmark size={17} strokeWidth={1.6} fill={saved ? "currentColor" : "none"} />
        </IconButton>
        <IconButton label="Comment in chat" className="ml-1.5" onClick={comment}>
          <MessageCircle size={17} strokeWidth={1.6} />
        </IconButton>
        <IconButton label="Hide the side panel" className="ml-1.5" onClick={() => useUi.getState().setLayout(room.roomId, "chat")}>
          <X size={18} strokeWidth={1.6} />
        </IconButton>
      </div>
      {tabs.map((t) => (
        <div key={t.id} className={t.id === item.id ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <AppFrame roomId={room.roomId} item={t} state={timeline.appStates[t.id]} members={room.members} displayMode={fullscreen ? "fullscreen" : "inline"} />
        </div>
      ))}
    </section>
  );
}
