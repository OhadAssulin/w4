import { useEffect, useMemo, useRef } from "react";
import { AppPanel } from "@/components/apps/AppPanel";
import { CallStage, CallStrip } from "@/components/calls/CallStage";
import { Composer } from "@/components/conversation/Composer";
import { DelegationNotice } from "@/components/conversation/DelegationNotice";
import { ThreadPanel } from "@/components/conversation/thread/ThreadPanel";
import { ConversationHeader } from "@/components/conversation/ConversationHeader";
import { InviteView } from "@/components/conversation/InviteView";
import { Timeline } from "@/components/conversation/Timeline";
import { PermissionsPanel } from "@/components/permissions/PermissionsPanel";
import { useCalls } from "@/core/calls/store";
import { usePhone } from "@/hooks/usePhone";
import type { AppItem } from "@/core/types";
import { useRoom, useRoomTimeline } from "@/hooks/useRoom";
import { chatWidthStyle, SplitDivider, useChatWidth } from "@/components/conversation/SplitDivider";
import { useUi, type Layout } from "@/stores/ui";
import { ReadOnlyContext, type ReadOnlyView } from "@/components/conversation/read-only";
import type { RoomTimeline } from "@/core/types";
import { Eye } from "lucide-react";

/** The timeline as the agent sees it: its own messages are "mine". */
function asSeenBy(t: RoomTimeline, agentMxid: string): RoomTimeline {
  return { ...t, items: t.items.map((i) => ({ ...i, isMine: i.senderId === agentMxid })) };
}

function ReadOnlyBar({ view }: { view: ReadOnlyView }) {
  return (
    <div className="flex h-[58px] shrink-0 items-center justify-center gap-2 border-t border-line-soft bg-header px-4 text-[13px] text-muted">
      <Eye size={15} className="text-accent-icon" />
      You're seeing this conversation as {view.agentName} sees it. Switch back to your W4 to reply.
    </div>
  );
}

function useAutoOpenApps(roomId: string, apps: AppItem[], loaded: boolean) {
  const lastSeen = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    lastSeen.current = undefined;
  }, [roomId]);
  useEffect(() => {
    if (!loaded) return;
    const latest = apps.at(-1);
    const ui = useUi.getState();
    const chosen = ui.openApp[roomId];
    if (lastSeen.current === undefined) {
      // First visit: open the latest app side by side, like the reference.
      lastSeen.current = latest?.id ?? null;
      if (latest && chosen === undefined) ui.openAppIn(roomId, latest.id, "split");
      return;
    }
    if (latest && latest.id !== lastSeen.current) {
      lastSeen.current = latest.id;
      if (!latest.isMine) ui.openAppIn(roomId, latest.id, ui.layoutByRoom[roomId] === "app" ? "app" : "split");
    }
  }, [apps, loaded, roomId]);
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
  const openId = useUi((s) => s.openApp[roomId] ?? null);
  const permissionsOpen = useUi((s) => s.permissionsOpen);
  const threadId = useUi((s) => s.openThread[roomId] ?? null);
  const apps = useMemo(() => timeline.items.filter((i): i is AppItem => i.kind === "app"), [timeline.items]);
  useAutoOpenApps(roomId, apps, timeline.loaded);
  const current = apps.find((a) => a.id === openId) ?? null;
  const inThisCall = useCalls((s) => s.active?.roomId === roomId);
  const callPanel = useCalls((s) => s.panel);
  // In a call here the call takes the right-hand panel (or a strip above the app).
  const showCall = inThisCall && (callPanel === "call" || !current);
  const phone = usePhone();
  const splitRef = useRef<HTMLDivElement>(null);
  const chatWidth = useChatWidth();
  const wide: Layout = showCall ? (layoutPref === "app" ? "app" : "split") : current ? layoutPref : "chat";
  // No room for split view on a phone: an app or call takes the whole screen.
  const layout: Layout = phone && wide === "split" ? "app" : wide;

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
    if (l === "chat") return ui.setLayout(roomId, "chat");
    const target = current ?? apps.at(-1);
    if (!target) return ui.toast("No app in this conversation yet. Ask an agent to make one.");
    ui.openAppIn(roomId, target.id, l);
  };

  return (
    <ReadOnlyContext.Provider value={perspective ?? null}>
    <div className="flex h-full min-w-0 flex-col">
      <LayoutShortcut onLayout={onLayout} />
      <ConversationHeader room={room} layout={layout} hasApp={apps.length > 0} onLayout={onLayout} />
      <DelegationNotice room={room} />
      <div ref={splitRef} className="relative flex min-h-0 flex-1">
        <div
          className={`flex min-h-0 min-w-0 flex-col bg-bg ${layout === "chat" ? "flex-1" : layout === "split" ? "shrink-0" : "hidden"}`}
          style={layout === "split" ? { width: chatWidthStyle(chatWidth) } : undefined}
        >
          <Timeline room={room} timeline={timeline} narrow={layout !== "chat"} />
          {perspective ? <ReadOnlyBar view={perspective} /> : <Composer room={room} timeline={timeline} narrow={layout !== "chat"} />}
        </div>
        {layout === "split" && (showCall || current) && <SplitDivider container={splitRef} />}
        {showCall && <CallStage room={room} hasApp={apps.length > 0} />}
        {current && !showCall && (
          <div className={layout === "chat" ? "hidden" : "relative flex min-w-0 flex-1 flex-col"}>
            {inThisCall && <CallStrip room={room} />}
            <AppPanel room={room} timeline={timeline} item={current} apps={apps} fullscreen={layout === "app"} />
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
    </div>
    </ReadOnlyContext.Provider>
  );
}
