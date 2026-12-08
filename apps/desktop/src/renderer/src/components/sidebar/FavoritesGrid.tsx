// Favorites, above Pinned (like Arc's): up to six icons, conversations and pinned
// websites, in a grid (favoriteColumns). Click to open; drag to reorder, or out
// to Pinned or Recent; right-click (or a long press) for its menu. New messages
// show as a count on the tile's corner.
import { memo } from "react";
import { Menu } from "@/components/common/Menu";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { useTooltip } from "@/components/common/Tooltip";
import { favoriteColumns, type FavoriteEntry } from "@/core/favorites";
import { sitePinKey } from "@/core/pinned-order";
import type { RoomSummary } from "@/core/types";
import { hostOf } from "@/core/layout/layout-names";
import { useRowMenu } from "@/hooks/useRowMenu";
import { showSite } from "@/screens/oldweb/oldweb-store";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import type { OldWebTab } from "../../../../shared/ipc";
import { useCompact } from "./compact";
import { favoriteRoomMenu, favoriteSiteMenu } from "./favorite-actions";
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
  const tip = useTooltip(unread ? `${label} · ${unread} new` : label);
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
      {tip.tip}
    </div>
  );
}

const RoomFavorite = memo(function RoomFavorite({ room, active, onOpen }: { room: RoomSummary; active: boolean; onOpen: (roomId: string) => void }) {
  const menu = useRowMenu(() => ({ item: { kind: "room", roomId: room.roomId }, label: room.name }));
  const dragged = useSidebarDrag((s) => isDragged(s, "room", room.roomId));
  return (
    <>
      <Tile favKey={room.roomId} label={room.name} name={room.name} active={active} dragged={dragged} onClick={() => onOpen(room.roomId)} bind={menu.bind} unread={active ? 0 : room.unread}>
        <RoomAvatar room={room} size={28} />
      </Tile>
      {menu.anchor && <Menu anchor={menu.anchor} items={favoriteRoomMenu(room)} onClose={menu.close} align="start" />}
    </>
  );
});

const SiteFavorite = memo(function SiteFavorite({ tab, active }: { tab: OldWebTab; active: boolean }) {
  const key = sitePinKey(tab);
  const name = tab.title || hostOf(tab.url);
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

interface Props {
  entries: FavoriteEntry[];
  active: string | null;
  activeSite: number | null;
  onOpen: (roomId: string) => void;
}

export function FavoritesGrid({ entries, active, activeSite, onOpen }: Props) {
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
        ) : (
          <SiteFavorite key={e.key} tab={e.tab} active={e.tab.id === activeSite} />
        ),
      )}
    </div>
  );
}
