import { Earth, Ellipsis, Link, Pin, PinOff, RotateCcw, Share, X } from "lucide-react";
import { memo, useState } from "react";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { bridge } from "@/core/config";
import { showSite } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import type { OldWebTab } from "../../../../shared/ipc";

export const siteHost = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function SiteIcon({ tab, size = 20 }: { tab: Pick<OldWebTab, "favicon">; size?: number }) {
  if (tab.favicon) return <img src={tab.favicon} alt="" width={size} height={size} className="shrink-0 rounded-[4px]" />;
  return <Earth size={size} strokeWidth={1.5} className="shrink-0 text-accent-icon" />;
}

function menuItems(tab: OldWebTab): MenuItem[] {
  const ui = useUi.getState();
  const awayFromPin = tab.pinned && tab.pinnedUrl !== null && tab.pinnedUrl !== tab.url;
  return [
    {
      label: tab.pinned ? "Unpin" : "Pin to top",
      icon: tab.pinned ? <PinOff size={15} /> : <Pin size={15} />,
      onSelect: () => bridge.oldWeb.setPinned(tab.id, !tab.pinned),
    },
    ...(awayFromPin
      ? [{ label: "Back to pinned page", icon: <RotateCcw size={15} />, onSelect: () => (bridge.oldWeb.resetToPinned(tab.id), showSite(tab.id)) }]
      : []),
    {
      label: "Copy link",
      icon: <Link size={15} />,
      divider: true,
      onSelect: () => void navigator.clipboard.writeText(tab.url).then(() => ui.toast("Link copied")),
    },
    { label: "Share to a conversation", icon: <Share size={15} />, onSelect: () => ui.set({ modal: { type: "share-url", url: tab.url, title: tab.title } }) },
    {
      label: tab.pinned ? "Close (stays pinned)" : "Close tab",
      icon: <X size={15} />,
      divider: true,
      onSelect: () => bridge.oldWeb.close(tab.id),
    },
  ];
}

/** A website in the sidebar, alongside conversations: favicon, page title and site. */
export const WebRow = memo(function WebRow({ tab, active }: { tab: OldWebTab; active: boolean }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  return (
    <div className="group relative" data-site={siteHost(tab.url)}>
      <button
        type="button"
        onClick={() => showSite(tab.id)}
        onAuxClick={(e) => e.button === 1 && bridge.oldWeb.close(tab.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          setAnchor(new DOMRect(e.clientX, e.clientY, 0, 0));
        }}
        aria-current={active ? "page" : undefined}
        className={`relative flex h-[58px] w-full items-center gap-[10px] overflow-hidden rounded-[8px] pr-2.5 pl-[11px] text-left transition-colors ${
          active ? "bg-lavender-row" : "hover:bg-black/[0.035]"
        }`}
      >
        {active && <span className="absolute inset-y-0 left-0 w-[3px] rounded-l-[8px] bg-accent-bar" />}
        <SiteIcon tab={tab} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[15px] leading-[20px] font-semibold ${active ? "text-accent-strong" : "text-ink"}`}>
            {tab.title || siteHost(tab.url)}
          </span>
          <span className="block truncate text-[13px] leading-[18px] text-muted">
            {siteHost(tab.url)}
            {tab.sleeping && tab.pinned ? " · Asleep" : ""}
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`Options for ${tab.title || siteHost(tab.url)}`}
        title="Options"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        className={`absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:bg-black/[0.06] hover:text-ink ${
          anchor ? "flex" : "invisible group-hover:visible"
        }`}
      >
        <Ellipsis size={16} />
      </button>
      {anchor && <Menu anchor={anchor} items={menuItems(tab)} onClose={() => setAnchor(null)} align="end" width={230} />}
    </div>
  );
});
