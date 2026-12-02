import { ChevronDown, Earth, Pin, ShieldCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { BackButton } from "@/components/common/BackButton";
import { IconButton } from "@/components/common/Button";
import { siteHost, SiteIcon } from "@/components/sidebar/WebRow";
import { bridge } from "@/core/config";
import { useUi } from "@/stores/ui";
import { AddressBar } from "./AddressBar";
import { activeTab, useOldWeb } from "./oldweb-store";
import { StartPage } from "./StartPage";
import { useViewBounds } from "./useViewBounds";

/** Like a conversation header: the site, who can see it (just you), and Pin. */
function OldWebHeader() {
  const tab = useOldWeb((s) => (s.draft ? undefined : activeTab(s)));
  return (
    <header className="drag flex h-[68px] shrink-0 items-center gap-3 border-b border-[#eae5ed] bg-header pr-[30px] pl-[26px] max-[700px]:gap-2 max-[700px]:pr-3 max-[700px]:pl-4">
      <BackButton />
      {tab ? <SiteIcon tab={tab} /> : <Earth size={20} strokeWidth={1.5} className="shrink-0 text-muted" />}
      <div className="min-w-0 flex-1 pl-0.5">
        <h1 className="truncate text-[17px] leading-[22px] font-semibold tracking-[-0.01em] text-ink">
          {tab ? tab.title || siteHost(tab.url) : "New tab"}
        </h1>
        <button
          type="button"
          disabled={!tab}
          title={tab ? "Share this page to a conversation" : "Only you can see what you browse"}
          onClick={() => tab && useUi.getState().set({ modal: { type: "share-url", url: tab.url, title: tab.title } })}
          className="-ml-1 mt-px flex items-center gap-1.5 rounded-[5px] px-1 text-[13px] leading-[18px] text-muted enabled:hover:bg-black/[0.04] enabled:hover:text-ink"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-online" />
          {tab ? `${siteHost(tab.url)} · Just you` : "Just you"}
          <ChevronDown size={13} />
        </button>
      </div>
      {tab && (
        <IconButton
          label={tab.pinned ? "Unpin this site" : "Pin this site (stays in the sidebar, keeps you signed in)"}
          active={tab.pinned}
          onClick={() => bridge.oldWeb.setPinned(tab.id, !tab.pinned)}
          className="no-drag h-9 w-9"
        >
          <Pin size={19} strokeWidth={1.6} className={tab.pinned ? "fill-current" : ""} />
        </IconButton>
      )}
      <span title="Websites run in a separate, private session. They can't see your conversations." className="flex h-9 w-9 items-center justify-center text-muted">
        <ShieldCheck size={21} strokeWidth={1.6} />
      </span>
    </header>
  );
}

function useOldWebShortcuts(address: React.RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;
      const s = useOldWeb.getState();
      const tab = activeTab(s);
      if (e.key === "l") address.current?.focus();
      else if (e.key === "d" && tab && !s.draft) bridge.oldWeb.setPinned(tab.id, !tab.pinned);
      else if (e.key === "w" && tab && !s.draft) bridge.oldWeb.close(tab.id);
      else if (e.key === "r" && tab) bridge.oldWeb.command("reload");
      else if (e.key === "[") bridge.oldWeb.command("back");
      else if (e.key === "]") bridge.oldWeb.command("forward");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [address]);
}

export function OldWeb() {
  const content = useRef<HTMLDivElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const showPage = useOldWeb((s) => !s.draft && activeTab(s) !== undefined);
  const overlay = useUi((s) => s.paletteOpen || s.launcherOpen || s.modal !== null);
  useViewBounds(content, showPage && !overlay);
  useOldWebShortcuts(address);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-header">
      <OldWebHeader />
      <AddressBar ref={address} />
      <div ref={content} className="relative min-h-0 flex-1 bg-surface">
        {!showPage && <StartPage />}
        {showPage && overlay && <div className="absolute inset-0 bg-[#f6f5f2]" aria-hidden="true" />}
      </div>
    </div>
  );
}
