import { useEffect, useMemo, useRef } from "react";
import { AppPanel } from "@/components/apps/AppPanel";
import { useStoredCopies } from "@/components/apps/stored-copies";
import { CallStage, CallStrip } from "@/components/calls/CallStage";
import { Composer } from "@/components/conversation/Composer";
import { DelegationNotice } from "@/components/conversation/DelegationNotice";
import { ThreadPanel } from "@/components/conversation/thread/ThreadPanel";
import { ConversationHeader } from "@/components/conversation/ConversationHeader";
import { CatchUpChip } from "@/components/ai/CatchUpChip";
import { InviteView } from "@/components/conversation/InviteView";
import { Timeline } from "@/components/conversation/Timeline";
import { PermissionsPanel } from "@/components/permissions/PermissionsPanel";
import { useCalls } from "@/core/calls/store";
import { usePhone } from "@/hooks/usePhone";
import { useRoomBackgroundOf } from "@/hooks/useRoomBackground";
import { placeOf, visibleTabs } from "@/core/app-tabs";
import type { AppItem } from "@/core/types";
import { useRoom, useRoomTimeline } from "@/hooks/useRoom";
import { chatWidthStyle, SplitDivider, useChatWidth } from "@/components/conversation/SplitDivider";
import { APP_HEIGHT, PhoneSplitBar, splitStyle, usePhoneShare } from "@/components/conversation/PhoneSplit";
import { useUi, type Layout } from "@/stores/ui";
import { ReadOnlyContext, type ReadOnlyView } from "@/components/conversation/read-only";
import type { RoomTimeline } from "@/core/types";
import { Eye } from "lucide-react";
import { RoomLayoutView } from "@/components/layout/RoomLayoutView";
import { useRoomLayout } from "@/core/layout/layout-model";
import { useBrand } from "@/core/brand";

/** The timeline as the agent sees it: its own messages are "mine". */
function asSeenBy(t: RoomTimeline, agentMxid: string): RoomTimeline {
  return { ...t, items: t.items.map((i) => ({ ...i, isMine: i.senderId === agentMxid })) };
}

function ReadOnlyBar({ view }: { view: ReadOnlyView }) {
  const { name: brand } = useBrand();
  return (
    <div className="flex h-[58px] shrink-0 items-center justify-center gap-2 border-t border-line-soft bg-header px-4 text-[13px] text-muted">
      <Eye size={15} className="text-accent-icon" />
      You're seeing this conversation as {view.agentName} sees it. Switch back to your {brand} to reply.
    </div>
  );
}

/** New apps from others open in the side panel when that's where they live; the first visit opens the latest one. */
function useAutoOpenApps(roomId: string, apps: AppItem[], loaded: boolean) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    seen.current = null;
  }, [roomId]);
  useEffect(() => {
    if (!loaded) return;
    const ui = useUi.getState();
    const inPanel = (a: AppItem) => placeOf(a.card, ui.appPlaces[a.id]) === "panel";
    if (!seen.current) {
      seen.current = new Set(apps.map((a) => a.id));
      const latest = apps.filter(inPanel).at(-1);
      if (latest && ui.openApp[roomId] === undefined) ui.openAppIn(roomId, latest.id, "split");
      return;
    }
    for (const a of apps) {
      if (seen.current.has(a.id)) continue;
      seen.current.add(a.id);
      if (!a.isMine && inPanel(a)) ui.openAppIn(roomId, a.id, ui.layoutByRoom[roomId] === "app" ? "app" : "split");
    }
  }, [apps, loaded, roomId]);
}

/** The side panel's tabs: apps that live there, the one showing among them. */
function usePanelTabs(roomId: string, apps: AppItem[]): { tabs: AppItem[]; current: AppItem | null } {
  const openId = useUi((s) => s.openApp[roomId] ?? null);
  const tabIds = useUi((s) => s.appTabs[roomId]);
  const places = useUi((s) => s.appPlaces);
  return useMemo(() => {
    const byId = new Map(apps.map((a) => [a.id, a]));
    const inPanel = (id: string) => {
      const a = byId.get(id);
      return Boolean(a && placeOf(a.card, places[id]) === "panel");
    };
    const tabs = visibleTabs(tabIds, openId, inPanel).map((id) => byId.get(id)!);
    return { tabs, current: tabs.find((t) => t.id === openId) ?? null };
  }, [apps, tabIds, openId, places]);
}

function LayoutShortcut({ onLayout }: { onLayout: (l: Layout) => void }) {
  const ref = useRef(onLayout);
  ref.current = onLayout;
  useEffect(() => {
    const on = (e: Event) => ref.current((e as CustomEvent<Layout>).detail);
    window.addEventListener("w4:layout", on);
    return () => window.removeEventListener("w4:layout", on);
  }, []);
  return null;
}

export function ConversationView({ roomId, perspective }: { roomId: string; perspective?: ReadOnlyView }) {
  const room = useRoom(roomId);
  const raw = useRoomTimeline(roomId);
  const agentMxid = perspective?.agentMxid;
  const timeline = useMemo(() => (agentMxid ? asSeenBy(raw, agentMxid) : raw), [raw, agentMxid]);
  const layoutPref = useUi((s) => s.layoutByRoom[roomId] ?? "chat");
  // The room split into areas (or being split, while you edit it): it replaces the chat and side panel.
  const { layout: roomLayout, editing } = useRoomLayout(room);
  const permissionsOpen = useUi((s) => s.permissionsOpen);
  const threadId = useUi((s) => s.openThread[roomId] ?? null);
  const apps = useMemo(() => timeline.items.filter((i): i is AppItem => i.kind === "app"), [timeline.items]);
  useAutoOpenApps(roomId, apps, timeline.loaded);
  useStoredCopies(apps);
  const { tabs, current } = usePanelTabs(roomId, apps);
  const inThisCall = useCalls((s) => s.active?.roomId === roomId);
  const callPanel = useCalls((s) => s.panel);
  const phone = usePhone();
  // A phone in a call shows the call or, under a call bar, the chat (the desktop shows both side by side).
  const chatInCall = phone && inThisCall && callPanel === "chat";
  // In a call here the call takes the right-hand panel (or a strip above the app).
  const showCall = inThisCall && !chatInCall && (callPanel === "call" || !current);
  const splitRef = useRef<HTMLDivElement>(null);
  const chatWidth = useChatWidth();
  const wide: Layout = chatInCall ? "chat" : showCall ? (layoutPref === "app" ? "app" : "split") : current ? layoutPref : "chat";
  // A phone stacks an app over the chat (PhoneSplit); a call takes the whole screen.
  const stacked = phone && Boolean(current) && !inThisCall;
  const layout: Layout = phone && wide === "split" && !stacked ? "app" : wide;
  const appShare = usePhoneShare();
  const { style: background, source: backgroundSource } = useRoomBackgroundOf(roomId);

  if (!room) {
    return (
      <div className="flex h-full items-center justify-center text-[14px] text-muted">
        This conversation isn't available anymore.
      </div>
    );
  }
  if (room.membership === "invite") {
    return perspective ? <div className="flex h-full items-center justify-center text-[14px] text-muted">You haven't joined this conversation yet.</div> : <InviteView room={room} />;
  }

  const onLayout = (l: Layout) => {
    const ui = useUi.getState();
    if (roomLayout) return;
    if (l === "chat") return ui.setLayout(roomId, "chat");
    const places = ui.appPlaces;
    const target = current ?? tabs.at(-1) ?? apps.filter((a) => placeOf(a.card, places[a.id]) === "panel").at(-1) ?? apps.at(-1);
    if (!target) return ui.toast("No app in this conversation yet. Ask an agent to make one.");
    ui.openAppIn(roomId, target.id, l);
  };

  return (
    <ReadOnlyContext.Provider value={perspective ?? null}>
    <div className="flex h-full min-w-0 flex-col">
      <LayoutShortcut onLayout={onLayout} />
      <ConversationHeader room={room} layout={layout} hasApp={apps.length > 0} onLayout={onLayout} />
      <DelegationNotice room={room} />
      {!perspective && <CatchUpChip roomId={room.roomId} />}
      {roomLayout ? (
        <div className="relative flex min-h-0 flex-1">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {inThisCall && <CallStrip room={room} />}
            <RoomLayoutView room={room} timeline={timeline} layout={roomLayout} editing={editing} />
          </div>
          {threadId && <ThreadPanel room={room} timeline={timeline} rootId={threadId} />}
          {permissionsOpen && !perspective && <PermissionsPanel room={room} timeline={timeline} />}
        </div>
      ) : (
      <div ref={splitRef} className={`relative flex min-h-0 flex-1 ${stacked ? "flex-col" : ""}`} style={stacked ? splitStyle(appShare) : undefined}>
        <div
          className={`flex min-h-0 min-w-0 flex-col bg-bg ${stacked ? "order-3 " : ""}${layout === "chat" || (stacked && layout === "split") ? "flex-1" : layout === "split" ? "shrink-0" : "hidden"}`}
          style={{ ...(layout === "split" && !stacked ? { width: chatWidthStyle(chatWidth) } : {}), ...background }}
          data-background={backgroundSource}
        >
          {chatInCall && <CallStrip room={room} />}
          <Timeline room={room} timeline={timeline} narrow={layout !== "chat"} />
          {perspective ? <ReadOnlyBar view={perspective} /> : <Composer room={room} timeline={timeline} narrow={layout !== "chat"} />}
        </div>
        {layout === "split" && !stacked && (showCall || current) && <SplitDivider container={splitRef} />}
        {stacked && current && <PhoneSplitBar roomId={room.roomId} layout={layout} app={current} timeline={timeline} container={splitRef} />}
        {showCall && <CallStage room={room} hasApp={apps.length > 0} />}
        {current && !showCall && (
          <div
            className={layout === "chat" ? "hidden" : `relative flex min-w-0 flex-col ${!stacked ? "flex-1" : layout === "split" ? "order-1 min-h-0 shrink-0" : "order-1 min-h-0 flex-1"}`}
            style={stacked && layout === "split" ? { height: APP_HEIGHT } : undefined}
            data-phone-app={stacked ? layout : undefined}
          >
            {inThisCall && <CallStrip room={room} />}
            <AppPanel room={room} timeline={timeline} item={current} tabs={tabs} apps={apps} fullscreen={layout === "app"} />
            {perspective && (
              <div className="absolute inset-x-0 top-12 bottom-0 flex items-end justify-center pb-4" aria-label="View only">
                <span className="rounded-full bg-dark/80 px-3 py-1 text-[12px] text-white">View only, as {perspective.agentName}</span>
              </div>
            )}
          </div>
        )}
        {threadId && <ThreadPanel room={room} timeline={timeline} rootId={threadId} />}
        {permissionsOpen && !perspective && <PermissionsPanel room={room} timeline={timeline} />}
      </div>
      )}
    </div>
    </ReadOnlyContext.Provider>
  );
}
