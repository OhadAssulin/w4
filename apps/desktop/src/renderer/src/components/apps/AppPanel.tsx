// The side panel: the conversation's apps as tabs, the one showing in full.
// Every open tab stays loaded (hidden when not showing), so switching keeps
// each app where you left it. A single app gets the whole panel (no tab bar).
import { usePhone } from "@/hooks/usePhone";
import type { AppItem, RoomSummary, RoomTimeline } from "@/core/types";
import { AppChangedBar } from "./AppChanged";
import { AppFrame } from "./AppFrame";
import { AppMenu } from "./AppMenu";
import { AppTabs } from "./AppTabs";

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
  const phone = usePhone();
  const menu = { roomId: room.roomId, item, tabs, apps, fullscreen };
  // One app: no tab bar, just the menu at its top right. More: their tabs, then the menu.
  const bar = tabs.length > 1;
  return (
    <section className="relative flex h-full min-w-0 flex-1 flex-col bg-panel" aria-label={`${item.card.title} app`}>
      {bar ? (
        <div data-app-bar="" className={`flex h-12 shrink-0 items-center gap-2 border-b border-line-soft pl-[14px] ${phone ? "pr-3" : "pr-[26px]"}`}>
          <AppTabs roomId={room.roomId} tabs={tabs} active={item} />
          <AppMenu {...menu} />
        </div>
      ) : (
        // Tucked in the corner, small, so it covers as little of the app as it can.
        <div className="absolute top-1 right-2 z-10">
          <AppMenu {...menu} floating />
        </div>
      )}
      {tabs.map((t) => (
        <div key={t.id} className={t.id === item.id ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <AppChangedBar roomId={room.roomId} item={t} />
          <AppFrame roomId={room.roomId} item={t} state={timeline.appStates[t.id]} members={room.members} displayMode={fullscreen ? "fullscreen" : "inline"} />
        </div>
      ))}
    </section>
  );
}
