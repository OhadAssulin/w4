import { Archive, ArchiveRestore, Bell, BellOff, Check, Ellipsis, LogOut, Pin, PinOff } from "lucide-react";
import { ProfileIcon } from "@/components/profiles/ProfileIcon";
import { memo, useState } from "react";
import { NamedIcon } from "@/components/common/Icon";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { folderOf, foldersIn } from "@/core/folders";
import { listTime } from "@/core/format";
import { leave } from "@/core/matrix/rooms-admin";
import { markRead, sidebarActions } from "@/core/matrix/sidebar";
import type { RoomSummary } from "@/core/types";
import { useRowMenu } from "@/hooks/useRowMenu";
import { useRooms } from "@/stores/rooms";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import { useUi } from "@/stores/ui";
import { currentProfiles } from "@/core/profiles";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { UniformTiles } from "@/components/common/tiles";
import { useTheme } from "@/core/theme";
import { folderPickerItems, recentSortItems, renameItems, roomFolderItems, runEdit as run } from "./folder-menus";
import { useCompact } from "./compact";
import { CompactTile } from "./CompactTile";

/** Its folder, and the folders of its profile (read when a menu opens). */
function folderState(room: RoomSummary) {
  const { sidebar } = useRooms.getState();
  return { folders: foldersIn(sidebar, room.workspace), current: folderOf(sidebar, room.roomId) };
}

function menuItems(room: RoomSummary, openPicker: () => void, zone: RowZone): MenuItem[] {
  const pinned = useRooms.getState().sidebar.pinned.includes(room.roomId);
  const { folders, current } = folderState(room);
  const items: MenuItem[] = [
    ...renameItems(room),
    {
      label: pinned ? "Unpin" : "Pin to top",
      icon: pinned ? <PinOff size={15} /> : <Pin size={15} />,
      onSelect: () => run(sidebarActions.togglePin(room.roomId)),
    },
    ...roomFolderItems(room, folders, current, openPicker),
    ...currentProfiles()
      .filter((p) => p.id !== room.workspace)
      .map((p, i) => ({
        label: `Move to ${p.name}`,
        icon: <ProfileIcon profile={p} className="w-[15px] text-center text-[13px] leading-none" />,
        divider: i === 0,
        onSelect: () => run(sidebarActions.moveTo(room.roomId, p.id), `Moved to ${p.name}`),
      })),
    ...recentSortItems(zone),
    { label: "Mark as read", icon: <Check size={15} />, divider: true, onSelect: () => run(markRead(room.roomId)) },
    {
      label: room.muted ? "Unmute notifications" : "Mute notifications",
      icon: room.muted ? <Bell size={15} /> : <BellOff size={15} />,
      onSelect: () => run(sidebarActions.mute(room.roomId, !room.muted), room.muted ? "Notifications on" : "Muted"),
    },
    {
      label: room.archived ? "Unarchive" : "Archive",
      icon: room.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />,
      onSelect: () => run(sidebarActions.archive(room.roomId, !room.archived), room.archived ? undefined : "Archived"),
    },
    {
      label: room.kind === "dm" || room.kind === "agent" ? "Leave chat" : "Leave conversation",
      icon: <LogOut size={15} />,
      danger: true,
      onSelect: () => {
        if (confirm(`Leave “${room.name}”? You'll stop receiving its messages.`)) {
          useUi.getState().go({ type: "home" });
          run(leave(room.roomId));
        }
      },
    },
  ];
  return items;
}

/** Where a row is: what dropping something on it means (invites don't drag). */
export type RowZone = "invite" | "pinned" | "folder" | "recent" | "archived";

interface Props {
  room: RoomSummary;
  active: boolean;
  onOpen: (roomId: string) => void;
  zone: RowZone;
  /** The folder it's shown in (zone "folder"). */
  folderId?: string;
}

/** The folder picker, opened from "Add to folder" / "Move to another folder". */
function FolderPicker({ room, anchor, onClose }: { room: RoomSummary; anchor: DOMRect; onClose: () => void }) {
  const { folders, current } = folderState(room);
  return <Menu anchor={anchor} items={folderPickerItems(room, folders, current)} onClose={onClose} align="end" width={230} />;
}

/** Right side of a row: unread count, else a pin (pinned) or the time (W4 / Dark). */
function RowEnd({ room, active, unread, modern }: { room: RoomSummary; active: boolean; unread: boolean; modern: boolean }) {
  const showTime = room.lastEvent && (modern ? !room.pinned || unread : active || unread);
  return (
    <span className="flex shrink-0 flex-col items-end gap-1 self-center group-hover:invisible">
      {room.muted && <BellOff size={14} strokeWidth={1.7} className="text-faint" aria-label="Muted" />}
      {modern && room.pinned && !unread && <Pin size={17} strokeWidth={1.6} className="text-muted" aria-label="Pinned" />}
      {showTime && <span className={`text-[13px] ${unread && modern ? "font-medium text-accent" : "text-muted"}`}>{listTime(room.lastTs)}</span>}
      {unread && (
        <span className="min-w-[18px] rounded-full bg-accent px-1.5 text-center text-[11px] leading-[18px] font-semibold text-surface">
          {room.unread > 9 ? "9+" : room.unread}
        </span>
      )}
      {room.membership === "invite" && <span className="h-2 w-2 rounded-full bg-cta" />}
    </span>
  );
}

/** A narrow sidebar's row: the conversation's picture, its name in the tooltip, unread on the corner. */
function CompactRow({ room, active, unread, onOpen, bind }: { room: RoomSummary; active: boolean; unread: boolean; onOpen: (roomId: string) => void; bind: object }) {
  const count = room.membership === "invite" ? "!" : room.unread > 9 ? "9+" : String(room.unread);
  return (
    <CompactTile
      active={active}
      label={unread ? `${room.name}, ${room.unread} unread` : room.name}
      tooltip={unread ? `${room.name} · ${room.unread} unread` : room.name}
      onClick={() => onOpen(room.roomId)}
      bind={bind}
      name={room.name}
    >
      <UniformTiles.Provider value>
        <RoomAvatar room={room} size={38} />
      </UniformTiles.Provider>
      {(unread || room.membership === "invite") && (
        <span className="absolute top-0.5 right-0.5 min-w-[17px] rounded-full border-2 border-sidebar bg-accent px-1 text-center text-[10px] leading-[13px] font-semibold text-surface">
          {count}
        </span>
      )}
      {room.muted && <BellOff size={11} className="absolute right-1 bottom-1 text-faint" aria-hidden="true" />}
    </CompactTile>
  );
}

export const RoomRow = memo(function RoomRow({ room, active, onOpen, zone, folderId }: Props) {
  const menu = useRowMenu(zone === "invite" ? undefined : () => ({ item: { kind: "room", roomId: room.roomId }, label: room.name }));
  const [picker, setPicker] = useState<DOMRect | null>(null);
  const dragged = useSidebarDrag((s) => isDragged(s, "room", room.roomId));
  const compact = useCompact();
  const { modern } = useTheme();
  const unread = room.unread > 0 && !active;
  return (
    <div
      className={`group relative transition-opacity ${dragged ? "opacity-40" : ""}`}
      data-drop={zone === "invite" ? undefined : "room"}
      data-room={room.roomId}
      data-zone={zone}
      data-folder={folderId}
      data-pin-key={zone === "pinned" ? room.roomId : undefined}
      data-recent-key={zone === "recent" ? room.roomId : undefined}
      // A line between it and the row above (styles: [data-sidebar-row]); not beside the one you're on.
      data-sidebar-row={compact ? undefined : ""}
      data-active={active ? "" : undefined}
    >
      {compact ? (
        <CompactRow room={room} active={active} unread={unread} onOpen={onOpen} bind={menu.bind} />
      ) : (
        <>
          <button
            type="button"
            onClick={() => onOpen(room.roomId)}
            {...menu.bind}
            aria-current={active ? "page" : undefined}
            title={room.name}
            className={`relative flex w-full items-center overflow-hidden text-left transition-colors ${menu.phone ? "select-none [-webkit-touch-callout:none]" : ""} ${
              modern ? "h-[64px] gap-3 rounded-[10px] pr-3 pl-[10px]" : "h-[58px] gap-[10px] rounded-[8px] pr-2.5 pl-[11px]"
            } ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
          >
            {active && <span className="absolute inset-y-0 left-0 w-[3px] bg-accent-bar" />}
            {modern ? (
              <UniformTiles.Provider value>
                <RoomAvatar room={room} size={40} />
              </UniformTiles.Provider>
            ) : <NamedIcon name={room.icon} size={20} className="shrink-0 text-accent-icon" />}
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-[15px] leading-[20px] font-semibold ${active ? "text-accent-strong" : "text-ink"}`}>
                {room.name}
              </span>
              <span className={`block truncate text-[13px] leading-[18px] ${unread ? "font-medium text-ink-2" : "text-muted"}`}>
                {room.typingNames.length > 0 ? (
                  <span className="text-accent">{modern ? room.previewPlain : room.preview}</span>
                ) : modern ? (
                  room.previewPlain
                ) : (
                  room.preview
                )}
              </span>
            </span>
            <RowEnd room={room} active={active} unread={unread} modern={modern} />
          </button>
          <button
            type="button"
            aria-label={`Options for ${room.name}`}
            title="Options"
            onClick={(e) => menu.openAt(e.currentTarget)}
            className={`absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:bg-hover hover:text-ink ${
              menu.anchor || picker ? "flex" : "invisible group-hover:visible"
            }`}
          >
            <Ellipsis size={16} />
          </button>
        </>
      )}
      {menu.anchor && <Menu anchor={menu.anchor} items={menuItems(room, () => setPicker(menu.anchor), zone)} onClose={menu.close} align={compact ? "start" : "end"} />}
      {picker && <FolderPicker room={room} anchor={picker} onClose={() => setPicker(null)} />}
    </div>
  );
});
