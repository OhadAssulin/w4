// An agent's app as a sidebar tab, alongside conversations and websites: its
// icon, its title, and the conversation it's in. Click: the app on its own.
import type { SidebarApp } from "@w4/events";
import { Pin } from "lucide-react";
import { memo } from "react";
import { NamedIcon } from "@/components/common/Icon";
import { Menu } from "@/components/common/Menu";
import { tileRadius, UNIFORM_TILE } from "@/components/common/tiles";
import { appKey } from "@/core/sidebar-apps";
import { useTheme } from "@/core/theme";
import { useRowMenu } from "@/hooks/useRowMenu";
import { useRooms } from "@/stores/rooms";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import { appTabMenu, openAppTab } from "./app-tab-actions";
import { useCompact } from "./compact";
import { useAppName } from "./tab-names";
import { CompactTile } from "./CompactTile";
import { RowButton, RowLines, RowOptionsButton } from "./RowParts";

/** An app's icon on a tile (a sidebar row's, a favorite's). */
export function AppIcon({ app, size = 40 }: { app: Pick<SidebarApp, "icon">; size?: number }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center" style={{ ...UNIFORM_TILE, width: size, height: size, borderRadius: tileRadius(size) }}>
      <NamedIcon name={app.icon ?? "app-window"} size={Math.round(size * 0.5)} />
    </span>
  );
}

export const AppRow = memo(function AppRow({ app, active, zone }: { app: SidebarApp; active: boolean; zone: "pinned" | "recent" }) {
  const key = appKey(app.eventId);
  const roomName = useRooms((s) => s.rooms[app.roomId]?.name);
  const title = useAppName(app);
  const menu = useRowMenu(() => ({ item: { kind: "app", key }, label: title }));
  const dragged = useSidebarDrag((s) => isDragged(s, "app", key));
  const compact = useCompact();
  const { modern } = useTheme();
  const where = roomName ? `App · ${roomName}` : "App";
  return (
    <div
      className={`group relative transition-opacity ${dragged ? "opacity-40" : ""}`}
      data-app={app.eventId}
      data-drop="app"
      data-zone={zone}
      data-pin-key={zone === "pinned" ? key : undefined}
      data-recent-key={zone === "recent" ? key : undefined}
      data-sidebar-row={compact ? undefined : ""}
      data-active={active ? "" : undefined}
    >
      {compact ? (
        <CompactTile active={active} label={title} tooltip={`${title} · ${where}`} onClick={() => openAppTab(app)} bind={menu.bind}>
          <AppIcon app={app} size={38} />
        </CompactTile>
      ) : (
        <>
          <RowButton modern={modern} active={active} phone={menu.phone} bind={menu.bind} onClick={() => openAppTab(app)} title={title}>
            {modern ? <AppIcon app={app} /> : <NamedIcon name={app.icon ?? "app-window"} size={20} className="shrink-0 text-accent-icon" />}
            <RowLines name={title} active={active}>
              {where}
            </RowLines>
            {modern && zone === "pinned" && <Pin size={17} strokeWidth={1.6} className="shrink-0 text-muted group-hover:invisible" aria-label="Pinned" />}
          </RowButton>
          <RowOptionsButton name={title} shown={Boolean(menu.anchor)} onOpen={menu.openAt} />
        </>
      )}
      {menu.anchor && <Menu anchor={menu.anchor} items={appTabMenu(app)} onClose={menu.close} align={compact ? "start" : "end"} width={230} />}
    </div>
  );
});
