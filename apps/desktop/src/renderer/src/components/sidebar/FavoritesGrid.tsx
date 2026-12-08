// Favorites, above Pinned (like Arc's): up to six icons, conversations, pinned
// websites and agents' apps, in a grid (favoriteColumns). Click to open; drag to reorder, or out
// to Pinned or Recent; right-click (or a long press) for its menu. New messages
// show as a count on the tile's corner.
import { memo } from "react";
import { Menu } from "@/components/common/Menu";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { useTooltip } from "@/components/common/Tooltip";
import { favoriteColumns, type FavoriteEntry } from "@/core/favorites";
import { sitePinKey } from "@/core/pinned-order";
import type { RoomSummary } from "@/core/types";
import { useRowMenu } from "@/hooks/useRowMenu";
import { usePhone } from "@/hooks/usePhone";
import { showSite } from "@/screens/oldweb/oldweb-store";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import type { OldWebTab } from "../../../../shared/ipc";
import { useCompact } from "./compact";
import type { SidebarApp } from "@w4/events";
import { appKey } from "@/core/sidebar-apps";
import { appTabMenu, openAppTab } from "./app-tab-actions";
import { AppIcon } from "./AppRow";
import { favoriteRoomMenu, favoriteSiteMenu } from "./favorite-actions";
import { useAppName, useSiteName, useTabName } from "./tab-names";
import { SiteIcon } from "./WebRow";

interface TileProps {
  favKey: string;
  label: string;
  active: boolean;
  dragged: boolean;
  onClick: () => void;
  /** useRowMenu's handlers. */
  bind: object;
  /** New messages (a conversation). */
  unread?: number;
  name?: string;
  children: React.ReactNode;
}

function Tile({ favKey, label, active, dragged, onClick, bind, unread = 0, name, children }: TileProps) {
  const compact = useCompact();
  // No hover on a phone: the name goes under the tile (as on a home screen), not in a tooltip.
  const phone = usePhone();
  const tip = useTooltip(phone ? null : unread ? `${label} · ${unread} new` : label);
  return (
    <div data-fav-key={favKey} className={`relative transition-opacity ${dragged ? "opacity-40" : ""} ${compact ? "mx-auto" : ""}`}>
      <button
        type="button"
        onClick={onClick}
        {...bind}
        {...tip.bind}
        aria-current={active ? "page" : undefined}
        aria-label={unread ? `${label}, ${unread} unread` : label}
        data-name={name}
        className={`flex items-center justify-center rounded-[12px] transition-colors ${compact ? "h-[52px] w-[52px]" : "h-[48px] w-full"} ${
          active ? "bg-surface shadow-[0_1px_4px_rgba(18,26,36,0.16)] ring-1 ring-line" : "bg-ink/[0.05] hover:bg-ink/[0.09]"
        }`}
      >
        {children}
      </button>
      {unread > 0 && (
        <span
          data-fav-unread=""
          className="pointer-events-none absolute -top-1 -right-1 min-w-[18px] rounded-full border-2 border-sidebar bg-accent px-1 text-center text-[10px] leading-[14px] font-semibold text-surface"
        >
          {unread > 9 ? "9+" : unread}
        </span>
      )}
      {phone && (
        <span aria-hidden="true" className="mt-1 block truncate px-0.5 text-center text-[11px] leading-[14px] text-muted">
          {label}
        </span>
      )}
      {tip.tip}
    </div>
  );
}

const RoomFavorite = memo(function RoomFavorite({ room, active, onOpen }: { room: RoomSummary; active: boolean; onOpen: (roomId: string) => void }) {
  const name = useTabName(room.roomId, room.name);
  const menu = useRowMenu(() => ({ item: { kind: "room", roomId: room.roomId }, label: name }));
  const dragged = useSidebarDrag((s) => isDragged(s, "room", room.roomId));
  return (
    <>
      <Tile favKey={room.roomId} label={name} name={room.name} active={active} dragged={dragged} onClick={() => onOpen(room.roomId)} bind={menu.bind} unread={active ? 0 : room.unread}>
        <RoomAvatar room={room} size={28} />
      </Tile>
      {menu.anchor && <Menu anchor={menu.anchor} items={favoriteRoomMenu(room)} onClose={menu.close} align="start" />}
    </>
  );
});

const SiteFavorite = memo(function SiteFavorite({ tab, active }: { tab: OldWebTab; active: boolean }) {
  const key = sitePinKey(tab);
  const name = useSiteName(tab);
  const menu = useRowMenu(() => ({ item: { kind: "site", tabId: tab.id, key }, label: name }));
  const dragged = useSidebarDrag((s) => isDragged(s, "site", tab.id));
  return (
    <>
      <Tile favKey={key} label={name} active={active} dragged={dragged} onClick={() => showSite(tab.id)} bind={menu.bind}>
        <SiteIcon tab={tab} size={22} />
      </Tile>
      {menu.anchor && <Menu anchor={menu.anchor} items={favoriteSiteMenu(tab)} onClose={menu.close} align="start" width={230} />}
    </>
  );
});

const AppFavorite = memo(function AppFavorite({ app, active }: { app: SidebarApp; active: boolean }) {
  const key = appKey(app.eventId);
  const title = useAppName(app);
  const menu = useRowMenu(() => ({ item: { kind: "app", key }, label: title }));
  const dragged = useSidebarDrag((s) => isDragged(s, "app", key));
  return (
    <>
      <Tile favKey={key} label={title} active={active} dragged={dragged} onClick={() => openAppTab(app)} bind={menu.bind}>
        <AppIcon app={app} size={28} />
      </Tile>
      {menu.anchor && <Menu anchor={menu.anchor} items={appTabMenu(app)} onClose={menu.close} align="start" width={230} />}
    </>
  );
});

interface Props {
  entries: FavoriteEntry[];
  active: string | null;
  activeSite: number | null;
  /** The app tab showing (its card's event id). */
  activeApp: string | null;
  onOpen: (roomId: string) => void;
}

export function FavoritesGrid({ entries, active, activeSite, activeApp, onOpen }: Props) {
  const compact = useCompact();
  const columns = compact ? 1 : favoriteColumns(entries.length);
  return (
    <div
      data-section="favorites"
      data-drop="zone"
      data-zone="favorites"
      className="mt-2 mb-1 grid gap-2"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      aria-label="Favorites"
      role="group"
    >
      {entries.map((e) =>
        e.kind === "room" ? (
          <RoomFavorite key={e.key} room={e.room} active={e.room.roomId === active} onOpen={onOpen} />
        ) : e.kind === "site" ? (
          <SiteFavorite key={e.key} tab={e.tab} active={e.tab.id === activeSite} />
        ) : (
          <AppFavorite key={e.key} app={e.app} active={e.app.eventId === activeApp} />
        ),
      )}
    </div>
  );
}
