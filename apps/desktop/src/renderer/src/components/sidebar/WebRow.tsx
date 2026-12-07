import { Earth, Ellipsis, Globe, Link, Map as MapIcon, Pin, PinOff, RotateCcw, RotateCw, Share, X } from "lucide-react";
import { ProfileIcon } from "@/components/profiles/ProfileIcon";
import { hashTint, tintStyle } from "@/components/common/tints";
import { tileRadius, UNIFORM_TILE, UniformTiles, useUniformTiles } from "@/components/common/tiles";
import { useTheme } from "@/core/theme";
import { memo } from "react";
import { useRowMenu } from "@/hooks/useRowMenu";
import { sitePinKey } from "@/core/pinned-order";
import { tabRecentKey } from "@/core/recent-order";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import { useCompact } from "./compact";
import { CompactTile } from "./CompactTile";
import { recentSortItems } from "./folder-menus";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { bridge } from "@/core/config";
import { setSitePinned, showSite } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import type { OldWebTab } from "../../../../shared/ipc";
import { currentProfiles } from "@/core/profiles";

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

function isMaps(url: string): boolean {
  try {
    const u = new URL(url);
    return /(^|\.)maps\./.test(u.host) || /^\/maps(\/|$)/.test(u.pathname);
  } catch {
    return false;
  }
}

/** W4 / Dark: a site as a tinted rounded square (its favicon, or a globe or map). */
/** A website's tile: its favicon on a tint of its own, or on the uniform tile in a sidebar row (tiles.ts). */
export function SiteTile({ tab, size = 40 }: { tab: Pick<OldWebTab, "favicon" | "url">; size?: number }) {
  const uniform = useUniformTiles();
  const host = siteHost(tab.url);
  const maps = isMaps(tab.url);
  const tint = maps ? "olive" : /^(localhost|127\.|10\.|192\.168\.)/.test(host) ? "blue" : hashTint(host);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center"
      style={{ ...(uniform ? UNIFORM_TILE : tintStyle(tint)), width: size, height: size, borderRadius: tileRadius(size) }}
    >
      {tab.favicon ? (
        <img src={tab.favicon} alt="" width={Math.round(size * 0.5)} height={Math.round(size * 0.5)} className="rounded-[3px]" />
      ) : maps ? (
        <MapIcon size={Math.round(size * 0.5)} strokeWidth={1.7} />
      ) : (
        <Globe size={Math.round(size * 0.5)} strokeWidth={1.7} />
      )}
    </span>
  );
}

function siteMenuItems(tab: OldWebTab, zone: "pinned" | "recent"): MenuItem[] {
  const ui = useUi.getState();
  const awayFromPin = tab.pinned && tab.pinnedUrl !== null && tab.pinnedUrl !== tab.url;
  return [
    { label: "Reload", icon: <RotateCw size={15} />, onSelect: () => bridge.oldWeb.reload(tab.id) },
    {
      label: tab.pinned ? "Unpin" : "Pin to top",
      icon: tab.pinned ? <PinOff size={15} /> : <Pin size={15} />,
      divider: true,
      onSelect: () => setSitePinned(tab, !tab.pinned),
    },
    ...(awayFromPin
      ? [{ label: "Back to pinned page", icon: <RotateCcw size={15} />, onSelect: () => (bridge.oldWeb.resetToPinned(tab.id), showSite(tab.id)) }]
      : []),
    ...currentProfiles()
      .filter((p) => p.id !== tab.workspace)
      .map((p, i) => ({
        label: `Move to ${p.name}`,
        icon: <ProfileIcon profile={p} className="w-[15px] text-center text-[13px] leading-none" />,
        divider: i === 0,
        onSelect: () => {
          bridge.oldWeb.moveTo(tab.id, p.id);
          ui.toast(`Moved to ${p.name}. It opens with ${p.name}'s logins.`);
        },
      })),
    ...recentSortItems(zone),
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
export const WebRow = memo(function WebRow({ tab, active, zone }: { tab: OldWebTab; active: boolean; zone: "pinned" | "recent" }) {
  const key = sitePinKey(tab);
  const menu = useRowMenu(() => ({ item: { kind: "site", tabId: tab.id, key }, label: tab.title || siteHost(tab.url) }));
  const dragged = useSidebarDrag((s) => isDragged(s, "site", tab.id));
  const compact = useCompact();
  const { modern } = useTheme();
  return (
    <div
      className={`group relative transition-opacity ${dragged ? "opacity-40" : ""}`}
      data-site={siteHost(tab.url)}
      data-drop="site"
      data-zone={zone}
      data-pin-key={zone === "pinned" ? key : undefined}
      data-recent-key={zone === "recent" ? tabRecentKey(tab.id) : undefined}
      // A line between it and the row above (styles: [data-sidebar-row]); not beside the one you're on.
      data-sidebar-row={compact ? undefined : ""}
      data-active={active ? "" : undefined}
    >
      {compact ? (
        <CompactTile
          active={active}
          label={tab.title || siteHost(tab.url)}
          tooltip={`${tab.title || siteHost(tab.url)} · ${siteHost(tab.url)}`}
          onClick={() => showSite(tab.id)}
          bind={menu.bind}
        >
          <UniformTiles.Provider value>
            <SiteTile tab={tab} size={38} />
          </UniformTiles.Provider>
        </CompactTile>
      ) : (
        <>
          <button
            type="button"
            onClick={() => showSite(tab.id)}
            onAuxClick={(e) => e.button === 1 && bridge.oldWeb.close(tab.id)}
            {...menu.bind}
            aria-current={active ? "page" : undefined}
            className={`relative flex w-full items-center overflow-hidden text-left transition-colors ${menu.phone ? "select-none [-webkit-touch-callout:none]" : ""} ${
              modern ? "h-[64px] gap-3 rounded-[10px] pr-3 pl-[10px]" : "h-[58px] gap-[10px] rounded-[8px] pr-2.5 pl-[11px]"
            } ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
          >
            {active && <span className="absolute inset-y-0 left-0 w-[3px] bg-accent-bar" />}
            {modern ? (
              <UniformTiles.Provider value>
                <SiteTile tab={tab} />
              </UniformTiles.Provider>
            ) : (
              <SiteIcon tab={tab} />
            )}
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-[15px] leading-[20px] font-semibold ${active ? "text-accent-strong" : "text-ink"}`}>
                {tab.title || siteHost(tab.url)}
              </span>
              <span className="block truncate text-[13px] leading-[18px] text-muted">
                {siteHost(tab.url)}
                {tab.sleeping && tab.pinned ? " · Asleep" : ""}
              </span>
            </span>
            {modern && tab.pinned && <Pin size={17} strokeWidth={1.6} className="shrink-0 text-muted group-hover:invisible" aria-label="Pinned" />}
          </button>
          <button
            type="button"
            aria-label={`Options for ${tab.title || siteHost(tab.url)}`}
            title="Options"
            onClick={(e) => menu.openAt(e.currentTarget)}
            className={`absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:bg-hover hover:text-ink ${
              menu.anchor ? "flex" : "invisible group-hover:visible"
            }`}
          >
            <Ellipsis size={16} />
          </button>
        </>
      )}
      {menu.anchor && <Menu anchor={menu.anchor} items={siteMenuItems(tab, zone)} onClose={menu.close} align={compact ? "start" : "end"} width={230} />}
    </div>
  );
});
