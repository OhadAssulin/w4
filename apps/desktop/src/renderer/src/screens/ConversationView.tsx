import { useEffect, useMemo, useRef } from "react";
import { AppPanel } from "@/components/apps/AppPanel";
import { CallStage, CallStrip } from "@/components/calls/CallStage";
import { Composer } from "@/components/conversation/Composer";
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

export function ConversationView({ roomId }: { roomId: string }) {
  const room = useRoom(roomId);
  const timeline = useRoomTimeline(roomId);
  const layoutPref = useUi((s) => s.layoutByRoom[roomId] ?? "chat");
  const openId = useUi((s) => s.openApp[roomId] ?? null);
  const permissionsOpen = useUi((s) => s.permissionsOpen);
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
  if (room.membership === "invite") return <InviteView room={room} />;

  const onLayout = (l: Layout) => {
    const ui = useUi.getState();
    if (l === "chat") return ui.setLayout(roomId, "chat");
    const target = current ?? apps.at(-1);
    if (!target) return ui.toast("No app in this conversation yet. Ask an agent to make one.");
    ui.openAppIn(roomId, target.id, l);
  };

  return (
    <div className="flex h-full min-w-0 flex-col">
      <LayoutShortcut onLayout={onLayout} />
      <ConversationHeader room={room} layout={layout} hasApp={apps.length > 0} onLayout={onLayout} />
      <div ref={splitRef} className="relative flex min-h-0 flex-1">
        <div
          className={`flex min-h-0 min-w-0 flex-col bg-bg ${layout === "chat" ? "flex-1" : layout === "split" ? "shrink-0" : "hidden"}`}
          style={layout === "split" ? { width: chatWidthStyle(chatWidth) } : undefined}
        >
          <Timeline room={room} timeline={timeline} narrow={layout !== "chat"} />
          <Composer room={room} timeline={timeline} narrow={layout !== "chat"} />
        </div>
        {layout === "split" && (showCall || current) && <SplitDivider container={splitRef} />}
        {showCall && <CallStage room={room} hasApp={apps.length > 0} />}
        {current && !showCall && (
          <div className={layout === "chat" ? "hidden" : "flex min-w-0 flex-1 flex-col"}>
            {inThisCall && <CallStrip room={room} />}
            <AppPanel room={room} timeline={timeline} item={current} apps={apps} fullscreen={layout === "app"} />
          </div>
        )}
        {permissionsOpen && <PermissionsPanel room={room} timeline={timeline} />}
      </div>
    </div>
  );
}
