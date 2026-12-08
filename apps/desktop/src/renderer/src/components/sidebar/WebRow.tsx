import { Earth, Globe, Link, Map as MapIcon, Pin, PinOff, RotateCcw, RotateCw, Share, X } from "lucide-react";
import { hashTint, tintStyle } from "@/components/common/tints";
import { tileRadius, UNIFORM_TILE, UniformTiles, useUniformTiles } from "@/components/common/tiles";
import { hostOf } from "@/core/layout/layout-names";
import { useTheme } from "@/core/theme";
import { memo } from "react";
import { useRowMenu } from "@/hooks/useRowMenu";
import { sitePinKey } from "@/core/pinned-order";
import { tabRecentKey } from "@/core/recent-order";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import { useCompact } from "./compact";
import { CompactTile } from "./CompactTile";
import { moveToProfileItems, recentSortItems } from "./folder-menus";
import { RowButton, RowLines, RowOptionsButton } from "./RowParts";
import { favoriteSiteItem } from "./favorite-actions";
import { renameSiteItems, useSiteName } from "./tab-names";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { bridge } from "@/core/config";
import { setSitePinned, showSite } from "@/screens/oldweb/oldweb-store";
import { useUi } from "@/stores/ui";
import type { OldWebTab } from "../../../../shared/ipc";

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

/** A website's tile: its favicon on a tint of its own, or on the uniform tile in a sidebar row (tiles.ts). */
export function SiteTile({ tab, size = 40 }: { tab: Pick<OldWebTab, "favicon" | "url">; size?: number }) {
  const uniform = useUniformTiles();
  const host = hostOf(tab.url);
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
    favoriteSiteItem(tab),
    ...renameSiteItems(tab),
    ...(awayFromPin
      ? [{ label: "Back to pinned page", icon: <RotateCcw size={15} />, onSelect: () => (bridge.oldWeb.resetToPinned(tab.id), showSite(tab.id)) }]
      : []),
    ...moveToProfileItems(tab.workspace, (p) => {
      bridge.oldWeb.moveTo(tab.id, p.id);
      ui.toast(`Moved to ${p.name}. It opens with ${p.name}'s logins.`);
    }),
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
  const host = hostOf(tab.url);
  // Your name for it, if you gave it one (only you see it).
  const name = useSiteName(tab);
  const menu = useRowMenu(() => ({ item: { kind: "site", tabId: tab.id, key }, label: name }));
  const dragged = useSidebarDrag((s) => isDragged(s, "site", tab.id));
  const compact = useCompact();
  const { modern } = useTheme();
  return (
    <div
      className={`group relative transition-opacity ${dragged ? "opacity-40" : ""}`}
      data-site={host}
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
          label={name}
          tooltip={`${name} · ${host}`}
          onClick={() => showSite(tab.id)}
          bind={menu.bind}
        >
          <UniformTiles.Provider value>
            <SiteTile tab={tab} size={38} />
          </UniformTiles.Provider>
        </CompactTile>
      ) : (
        <>
          <RowButton
            modern={modern}
            active={active}
            phone={menu.phone}
            bind={menu.bind}
            onClick={() => showSite(tab.id)}
            onAuxClick={(e) => e.button === 1 && bridge.oldWeb.close(tab.id)}
          >
            {modern ? (
              <UniformTiles.Provider value>
                <SiteTile tab={tab} />
              </UniformTiles.Provider>
            ) : (
              <SiteIcon tab={tab} />
            )}
            <RowLines name={name} active={active}>
              {host}
              {tab.sleeping && tab.pinned ? " · Asleep" : ""}
            </RowLines>
            {modern && tab.pinned && <Pin size={17} strokeWidth={1.6} className="shrink-0 text-muted group-hover:invisible" aria-label="Pinned" />}
          </RowButton>
          <RowOptionsButton name={name} shown={Boolean(menu.anchor)} onOpen={menu.openAt} />
        </>
      )}
      {menu.anchor && <Menu anchor={menu.anchor} items={siteMenuItems(tab, zone)} onClose={menu.close} align={compact ? "start" : "end"} width={230} />}
    </div>
  );
});
