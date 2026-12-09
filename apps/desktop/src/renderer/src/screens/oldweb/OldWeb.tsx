import { ChevronDown, Earth, Minimize2, ShieldCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { BackButton } from "@/components/common/BackButton";
import type { MenuItem } from "@/components/common/Menu";
import { FullScreenButton, PinButton } from "@/components/common/TitleBarButtons";
import { TitleBarFrame } from "@/components/conversation/TitleBarFrame";
import { SiteIcon } from "@/components/sidebar/WebRow";
import { hostOf } from "@/core/layout/layout-names";
import { bridge } from "@/core/config";
import { exitFullScreen } from "@/core/fullscreen";
import { shortcutHint } from "@/core/shortcuts";
import { useUi } from "@/stores/ui";
import { AddressBar } from "./AddressBar";
import { SaveBar } from "./SaveBar";
import { FillBar } from "./FillBar";
import { activeTab, setSitePinned, useOldWeb } from "./oldweb-store";
import { StartPage } from "./StartPage";
import { useViewBounds } from "./useViewBounds";
import { canCoverPages } from "@/core/page-cover";
import { TabsButton } from "@/components/switcher/TabsButton";

/** Like a conversation header: the site, who can see it (just you), and Pin. */
function OldWebHeader() {
  const tab = useOldWeb((s) => (s.draft ? undefined : activeTab(s)));
  return (
    <header className="drag flex h-[68px] shrink-0 items-center gap-3 border-b border-line-soft bg-header pr-[30px] pl-[26px] max-[700px]:gap-2 max-[700px]:pr-3 max-[700px]:pl-4">
      <BackButton />
      {tab ? <SiteIcon tab={tab} /> : <Earth size={20} strokeWidth={1.5} className="shrink-0 text-muted" />}
      <div className="min-w-0 flex-1 pl-0.5">
        <h1 className="truncate text-[17px] leading-[22px] font-semibold tracking-[-0.01em] text-ink">
          {tab ? tab.title || hostOf(tab.url) : "New tab"}
        </h1>
        <button
          type="button"
          disabled={!tab}
          title={tab ? "Share this page to a conversation" : "Only you can see what you browse"}
          onClick={() => tab && useUi.getState().set({ modal: { type: "share-url", url: tab.url, title: tab.title } })}
          className="-ml-1 mt-px flex items-center gap-1.5 rounded-[5px] px-1 text-[13px] leading-[18px] text-muted enabled:hover:bg-hover enabled:hover:text-ink"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-online" />
          {tab ? `${hostOf(tab.url)} · Just you` : "Just you"}
          <ChevronDown size={13} />
        </button>
      </div>
      {tab && (
        <PinButton
          pinned={tab.pinned}
          label={tab.pinned ? "Unpin this site" : "Pin this site (stays in the sidebar, keeps you signed in)"}
          onToggle={() => setSitePinned(tab, !tab.pinned)}
        />
      )}
      {tab && <FullScreenButton />}
      <span title="Websites run in a separate, private session. They can't see your conversations." className="flex h-9 w-9 items-center justify-center text-muted">
        <ShieldCheck size={21} strokeWidth={1.6} />
      </span>
      <TabsButton />
    </header>
  );
}

/** Right-click the title bar: the address bar too (then hiding the title bar itself, see TitleBarFrame). */
function siteBarItems(): MenuItem[] {
  const ui = useUi.getState();
  return [{ label: ui.addressBar ? "Hide the address bar" : "Show the address bar", hint: shortcutHint("toggle-address-bar"), onSelect: () => ui.setAddressBar(!ui.addressBar) }];
}

function useOldWebShortcuts(address: React.RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;
      const s = useOldWeb.getState();
      const tab = activeTab(s);
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      // ⌘L shows the address bar if it's hidden, then puts you in it.
      if (e.key === "l") {
        if (!useUi.getState().addressBar) useUi.getState().setAddressBar(true);
        setTimeout(() => address.current?.focus(), 0);
      }
      else if (e.key === "d" && tab && !s.draft) setSitePinned(tab, !tab.pinned);
      else if (e.key === "w" && tab && !s.draft) bridge.oldWeb.close(tab.id);
      else if (e.key === "r" && tab) bridge.oldWeb.command("reload");
      else if (e.key === "[" || (e.key === "ArrowLeft" && e.metaKey && !typing)) bridge.oldWeb.command("back");
      else if (e.key === "]" || (e.key === "ArrowRight" && e.metaKey && !typing)) bridge.oldWeb.command("forward");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [address]);
}

/** In full screen the page has the window; this slim bar keeps the way out (Esc works too). */
function FullScreenBar() {
  const tab = useOldWeb((s) => (s.draft ? undefined : activeTab(s)));
  return (
    <div className="drag flex h-[30px] shrink-0 items-center gap-2 border-b border-line-soft bg-header px-3 text-[12px] text-muted">
      {tab && <SiteIcon tab={tab} size={14} />}
      <span className="min-w-0 flex-1 truncate">{tab ? tab.title || hostOf(tab.url) : ""}</span>
      <button type="button" onClick={exitFullScreen} className="no-drag flex h-6 items-center gap-1.5 rounded-[6px] px-2 text-ink-2 hover:bg-hover">
        <Minimize2 size={13} /> Exit full screen <kbd className="text-faint pointer-coarse:hidden">Esc</kbd>
      </button>
    </div>
  );
}

export function OldWeb() {
  const content = useRef<HTMLDivElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const showPage = useOldWeb((s) => !s.draft && activeTab(s) !== undefined);
  const overlay = useUi((s) => s.paletteOpen || s.launcherOpen || s.switcherOpen || s.modal !== null);
  // Overlays: the page steps aside for its snapshot (page-cover), or, where it can't, hides.
  const cover = canCoverPages();
  useViewBounds(content, showPage && (cover || !overlay));
  useOldWebShortcuts(address);
  const immersive = useUi((s) => s.immersive);
  // The address bar, shown or hidden (on this device; a page's right-click menu toggles it, see Shell).
  const addressBar = useUi((s) => s.addressBar);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-header">
      {immersive ? (
        <FullScreenBar />
      ) : (
        <>
          {/* Docked or undocked for every website (right-click it, or your shortcut, ⇧⌘B). */}
          <TitleBarFrame kind="site" items={siteBarItems}>
            <OldWebHeader />
          </TitleBarFrame>
          {addressBar && <AddressBar ref={address} />}
        </>
      )}
      <SaveBar />
      <FillBar />
      <div ref={content} className="relative min-h-0 flex-1 bg-surface">
        {!showPage && <StartPage />}
        {showPage && overlay && !cover && <div className="absolute inset-0 bg-warm" aria-hidden="true" />}
      </div>
    </div>
  );
}
