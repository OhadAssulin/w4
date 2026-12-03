// W4 / Dark on desktop: websites as a row of tabs across the top of the main
// area (the sidebar keeps conversations only). Pinned sites come first.
import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { Menu } from "@/components/common/Menu";
import { bridge } from "@/core/config";
import { showSite, useOldWeb } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import type { OldWebTab } from "../../../../shared/ipc";
import { SiteTile, siteHost, siteMenuItems } from "./WebRow";

function SiteTab({ tab, active }: { tab: OldWebTab; active: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const title = tab.title || siteHost(tab.url);
  return (
    <div className="group relative max-w-[460px] min-w-0 flex-1" data-site={siteHost(tab.url)}>
      <button
        type="button"
        role="tab"
        aria-selected={active}
        title={tab.url}
        onClick={() => showSite(tab.id)}
        onAuxClick={(e) => e.button === 1 && bridge.oldWeb.close(tab.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
        }}
        className={`flex h-[38px] w-full items-center gap-2.5 rounded-[10px] border bg-surface pr-8 pl-[6px] text-left transition-colors ${
          active ? "border-accent/50 shadow-[0_0_0_2px_color-mix(in_srgb,var(--w4-accent)_14%,transparent)]" : "border-line hover:border-accent-soft"
        }`}
      >
        <SiteTile tab={tab} size={26} />
        <span className={`min-w-0 truncate text-[14.5px] font-semibold ${tab.sleeping ? "text-muted" : "text-ink"}`}>{title}</span>
      </button>
      <button
        type="button"
        aria-label={tab.pinned ? `Close ${title} (stays pinned)` : `Close ${title}`}
        title={tab.pinned ? "Close (stays pinned)" : "Close tab"}
        onClick={() => bridge.oldWeb.close(tab.id)}
        className="invisible absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted group-hover:visible hover:bg-hover hover:text-ink"
      >
        <X size={14} />
      </button>
      {anchor && <Menu anchor={anchor} items={siteMenuItems(tab)} onClose={() => setAnchor(null)} width={230} />}
    </div>
  );
}

export function SiteTabStrip() {
  const tabs = useOldWeb((s) => s.tabs);
  const activeId = useOldWeb((s) => (s.draft ? null : s.activeId));
  const workspace = useUi((s) => s.workspace);
  const onWeb = useUi((s) => s.view.type === "oldweb");
  const here = useMemo(() => {
    const mine = tabs.filter((t) => t.workspace === workspace);
    return [...mine.filter((t) => t.pinned), ...mine.filter((t) => !t.pinned)];
  }, [tabs, workspace]);
  if (!here.length) return null;
  return (
    <div role="tablist" aria-label="Websites" className="drag flex h-[54px] shrink-0 items-center gap-2 border-b border-line bg-sidebar px-3">
      {here.map((t) => (
        <SiteTab key={t.id} tab={t} active={onWeb && t.id === activeId} />
      ))}
    </div>
  );
}
