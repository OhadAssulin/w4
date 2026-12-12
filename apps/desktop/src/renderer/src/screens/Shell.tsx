import { AppTabView } from "./app-tab/AppTabView";
import { useEffect } from "react";
import { ActiveCallPill } from "@/components/calls/ActiveCallPill";
import { IncomingCall } from "@/components/calls/IncomingCall";
import { Launcher } from "@/components/launcher/Launcher";
import { ModalHost } from "@/components/modals/ModalHost";
import { CommandPalette } from "@/components/palette/CommandPalette";
import { FloatingSidebar } from "@/components/sidebar/FloatingSidebar";
import { Sidebar, sidebarTint } from "@/components/sidebar/Sidebar";
import { useFullScreenSync } from "@/core/fullscreen";
import { launchRoom, rememberRoom, useActiveProfile, useProfileGuard } from "@/core/profiles";
import { rememberView } from "@/core/last-view";
import { usePageCover } from "@/core/page-cover";
import { useAreaViewJanitor } from "@/core/layout/use-area-view";
import { PageShots } from "@/components/web/PageShots";
import { WebPopup } from "@/components/web/WebPopup";
import { useOldWeb } from "./oldweb/oldweb-store";
import { usePhone } from "@/hooks/usePhone";
import { useShortcuts } from "@/hooks/useShortcuts";
import { useShortcutKeysEffect } from "@/core/shortcuts";
import { ConversationView } from "./ConversationView";
import { Home } from "./Home";
import { OldWeb } from "./oldweb/OldWeb";
import { People } from "./people/People";
import { Settings } from "./settings/Settings";
import { AgentStore } from "./store/AgentStore";
import { PerspectiveShell } from "./perspective/PerspectiveShell";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { bridge } from "@/core/config";
import { HandoffBanner } from "@/components/continuity/HandoffBanner";
import { startPasswords } from "@/core/passwords";
import { startAppAi } from "@/core/ai/start";
import { AiCard } from "@/components/ai/AiCard";
import { TabSwitcher } from "@/components/switcher/TabSwitcher";
import { markUsed, usageKey } from "@/core/tab-usage";

/** On launch, pick up where you left off: open the most recent conversation. */
function useOpenLastRoom(phone: boolean) {
  const loaded = useRooms((s) => s.loaded);
  useEffect(() => {
    // Phones start on the conversation list.
    if (!loaded || phone) return;
    const ui = useUi.getState();
    if (ui.view.type !== "home") return;
    const target = launchRoom(ui.workspace);
    if (target) ui.go({ type: "room", roomId: target });
  }, [loaded, phone]);
  const view = useUi((s) => s.view);
  // Which website is showing: a different one is a different "last open".
  const site = useOldWeb((s) => (s.draft ? null : s.activeId));
  useEffect(() => {
    // Phones show the list between things: that's not what you had open.
    if (!phone || view.type !== "home") rememberView(useUi.getState().workspace, view);
    // The phone's tab switcher puts what you used last first.
    const used = usageKey(view, site);
    if (used) markUsed(used);
    if (view.type !== "room") return;
    rememberRoom(useUi.getState().workspace, view.roomId);
  }, [view, site, phone]);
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
    case "app":
      return <AppTabView key={view.eventId} roomId={view.roomId} eventId={view.eventId} />;
    case "people":
      return <People />;
    case "settings":
      return <Settings tab={view.tab} />;
    default:
      return <Home />;
  }
}

/** Native pages' upkeep. Out of the Shell: it follows overlays, peeks and every room change, which would re-render the whole app. */
function PageEffects() {
  usePageCover();
  // Website areas' pages stay open while their areas do (no reload when you come back).
  useAreaViewJanitor();
  // Websites' and website areas' address bar: the main process offers to hide or show it in their menus.
  const addressBar = useUi((s) => s.addressBar);
  useEffect(() => bridge.oldWeb.setAddressBarShown(addressBar), [addressBar]);
  useEffect(() => bridge.oldWeb.onAddressBarToggle(() => useUi.getState().setAddressBar(!useUi.getState().addressBar)), []);
  // W4 Passwords: save offers, the address bar's key, "Manage passwords…".
  useEffect(() => startPasswords(), []);
  // App AI: the gate's state, so entry points show only when a feature can run.
  useEffect(() => startAppAi(), []);
  // The private AI card (a portal into <body>, over everything).
  return <AiCard />;
}

export function Shell() {
  const sidebarMode = useUi((s) => s.sidebarMode);
  const phone = usePhone();
  const home = useUi((s) => s.view.type === "home");
  const tint = sidebarTint(useActiveProfile());
  const perspective = useUi((s) => s.perspective);
  const immersive = useUi((s) => s.immersive);
  useShortcuts();
  // Yours (Settings → Shortcuts): the title bar, the address bar.
  useShortcutKeysEffect();
  useOpenLastRoom(phone);
  useFullScreenSync();
  useProfileGuard();
  if (perspective) {
    return (
      <>
        <PerspectiveShell perspective={perspective} />
        <WebPopup />
        <ModalHost />
        <PageEffects />
      </>
    );
  }
  if (phone) {
    // One screen at a time: the list, or what you opened from it (with a back button).
    return (
      // The list's profile tint reaches under the status bar and the home indicator too.
      <div className={`flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${home ? "bg-sidebar" : "bg-bg"}`} style={home && tint ? { background: tint } : undefined}>
        {home ? (
          <Sidebar />
        ) : (
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            <Main />
          </main>
        )}
        <CommandPalette />
        <Launcher />
        <TabSwitcher />
        <ModalHost />
        <IncomingCall />
        <ActiveCallPill />
        <HandoffBanner />
        <PageEffects />
      </div>
    );
  }
  return (
    <div className="flex h-full bg-bg">
      {!immersive && (sidebarMode === "docked" ? <Sidebar /> : <FloatingSidebar />)}
      <main className="relative flex min-w-0 flex-1 flex-col">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <Main />
        </div>
      </main>
      <PageShots />
      {/* A website's own window (window.open with a size…): over everything but W4's own overlays. */}
      <WebPopup />
      <CommandPalette />
      <Launcher />
      <ModalHost />
      <IncomingCall />
      <ActiveCallPill />
      <HandoffBanner />
      <PageEffects />
    </div>
  );
}
