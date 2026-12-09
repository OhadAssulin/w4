// An agent's app on its own, from its sidebar tab: full size, live, its state
// shared with its conversation like everywhere else (the card stays there).
// The header goes to its conversation, or closes the tab.
import { MessageCircle, X } from "lucide-react";
import { TabsButton } from "@/components/switcher/TabsButton";
import { useEffect, useRef, useState } from "react";
import { AppChangedBar } from "@/components/apps/AppChanged";
import { AppFrame } from "@/components/apps/AppFrame";
import { BackButton } from "@/components/common/BackButton";
import { Button, IconButton } from "@/components/common/Button";
import { NamedIcon } from "@/components/common/Icon";
import { closeAppTab } from "@/components/sidebar/app-tab-actions";
import { appsOf } from "@/core/layout/layout-model";
import { paginate } from "@/core/matrix/engine";
import { appKey, findApp } from "@/core/sidebar-apps";
import { useTabName } from "@/components/sidebar/tab-names";
import { useRoom, useRoomTimeline } from "@/hooks/useRoom";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

/** Loads older messages, a few pages at most, until the app's card is in. */
function useFindCard(roomId: string, found: boolean, canPaginate: boolean): boolean {
  const pages = useRef(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (found || !canPaginate || busy || pages.current >= 5) return;
    pages.current += 1;
    setBusy(true);
    void paginate(roomId).finally(() => setBusy(false));
  }, [roomId, found, canPaginate, busy]);
  return busy || (!found && canPaginate && pages.current < 5);
}

export function AppTabView({ roomId, eventId }: { roomId: string; eventId: string }) {
  const room = useRoom(roomId);
  const timeline = useRoomTimeline(roomId);
  const tab = useRooms((s) => findApp(s.sidebar, eventId));
  const item = appsOf(timeline).find((a) => a.id === eventId);
  const looking = useFindCard(roomId, Boolean(item), timeline.canPaginate);
  // The tab's name: yours, if you gave it one.
  const title = useTabName(appKey(eventId), item?.card.title ?? tab?.title ?? "App");
  const icon = item?.card.icon ?? tab?.icon ?? "app-window";
  const close = () => closeAppTab({ roomId, eventId });
  return (
    <section className="flex h-full min-w-0 flex-1 flex-col bg-bg" aria-label={title} data-app-tab={eventId}>
      <header className="drag flex h-[58px] shrink-0 items-center gap-3 border-b border-line-soft bg-header pr-4 pl-6 max-[700px]:gap-2 max-[700px]:pr-2 max-[700px]:pl-3">
        <BackButton />
        <NamedIcon name={icon} size={20} className="shrink-0 text-accent-icon" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[16px] leading-[21px] font-semibold text-ink">{title}</h1>
          {room && <p className="truncate text-[12.5px] leading-[17px] text-muted">In {room.name}</p>}
        </div>
        {room && (
          <Button size="sm" variant="ghost" onClick={() => useUi.getState().go({ type: "room", roomId })}>
            <MessageCircle size={15} /> <span className="max-[700px]:hidden">Open its conversation</span>
          </Button>
        )}
        <IconButton label="Close tab" onClick={close}>
          <X size={17} />
        </IconButton>
        <TabsButton />
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        {!room ? (
          <Missing text="You're no longer in the conversation this app is in." onClose={close} />
        ) : item ? (
          <>
            <AppChangedBar roomId={roomId} item={item} />
            <AppFrame roomId={roomId} item={item} state={timeline.appStates[item.id]} members={room.members} displayMode="fullscreen" />
          </>
        ) : looking || !timeline.loaded ? (
          <div className="flex flex-1 items-center justify-center text-[13px] text-muted">Opening {title}…</div>
        ) : (
          <Missing text="This app isn't in its conversation any more." onClose={close} />
        )}
      </div>
    </section>
  );
}

function Missing({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-[14px] text-muted">
      {text}
      <Button size="sm" onClick={onClose}>
        Close tab
      </Button>
    </div>
  );
}
