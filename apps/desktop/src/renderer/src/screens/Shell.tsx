import { useEffect } from "react";
import { ActiveCallPill } from "@/components/calls/ActiveCallPill";
import { IncomingCall } from "@/components/calls/IncomingCall";
import { Launcher } from "@/components/launcher/Launcher";
import { ModalHost } from "@/components/modals/ModalHost";
import { CommandPalette } from "@/components/palette/CommandPalette";
import { CollapsedRail } from "@/components/sidebar/CollapsedRail";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { SiteTabStrip } from "@/components/sidebar/SiteTabStrip";
import { useTheme } from "@/core/theme";
import { usePhone } from "@/hooks/usePhone";
import { useShortcuts } from "@/hooks/useShortcuts";
import { ConversationView } from "./ConversationView";
import { Home } from "./Home";
import { OldWeb } from "./oldweb/OldWeb";
import { People } from "./people/People";
import { Settings } from "./settings/Settings";
import { AgentStore } from "./store/AgentStore";
import { PerspectiveShell } from "./perspective/PerspectiveShell";
import { buildSections } from "@/core/room-model";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

/** On launch, pick up where you left off: open the most recent conversation. */
function useOpenLastRoom(phone: boolean) {
  const loaded = useRooms((s) => s.loaded);
  useEffect(() => {
    // Phones start on the conversation list.
    if (!loaded || phone) return;
    const ui = useUi.getState();
    if (ui.view.type !== "home") return;
    const { rooms, sidebar } = useRooms.getState();
    const s = buildSections(Object.values(rooms), sidebar, ui.workspace);
    const last = localStorage.getItem("w4.lastRoom");
    const target = (last && rooms[last] ? last : null) ?? s.pinned[0]?.roomId ?? s.recent[0]?.roomId;
    if (target) ui.go({ type: "room", roomId: target });
  }, [loaded, phone]);
  const view = useUi((s) => s.view);
  useEffect(() => {
    if (view.type === "room") localStorage.setItem("w4.lastRoom", view.roomId);
  }, [view]);
}

function Main() {
  const view = useUi((s) => s.view);
  switch (view.type) {
    case "room":
      return <ConversationView key={view.roomId} roomId={view.roomId} />;
    case "store":
      return <AgentStore view={view} />;
    case "oldweb":
      return <OldWeb />;
    case "people":
      return <People />;
    case "settings":
      return <Settings tab={view.tab} />;
    default:
      return <Home />;
  }
}

export function Shell() {
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const { modern } = useTheme();
  const phone = usePhone();
  const home = useUi((s) => s.view.type === "home");
  const perspective = useUi((s) => s.perspective);
  useShortcuts();
  useOpenLastRoom(phone);
  if (perspective && !phone) {
    return (
      <>
        <PerspectiveShell perspective={perspective} />
        <ModalHost />
      </>
    );
  }
  if (phone) {
    // One screen at a time: the list, or what you opened from it (with a back button).
    return (
      <div className={`flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${home ? "bg-sidebar" : "bg-bg"}`}>
        {home ? (
          <Sidebar />
        ) : (
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <Main />
          </main>
        )}
        <CommandPalette />
        <Launcher />
        <ModalHost />
        <IncomingCall />
        <ActiveCallPill />
      </div>
    );
  }
  return (
    <div className="flex h-full bg-bg">
      {collapsed ? <CollapsedRail /> : <Sidebar />}
      <main className="relative flex min-w-0 flex-1 flex-col">
        {modern && <SiteTabStrip />}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <Main />
        </div>
      </main>
      <CommandPalette />
      <Launcher />
      <ModalHost />
      <IncomingCall />
      <ActiveCallPill />
    </div>
  );
}
