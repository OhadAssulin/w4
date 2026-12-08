import { Archive, ArchiveRestore, Bell, BellOff, Check, LogOut, Pin, PinOff } from "lucide-react";
import { roomRowAiItems } from "@/core/ai/entry-points";
import { memo, useState } from "react";
import { NamedIcon } from "@/components/common/Icon";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { folderOf, foldersIn } from "@/core/folders";
import { listTime } from "@/core/format";
import { leave } from "@/core/matrix/rooms-admin";
import { markRead, sidebarActions } from "@/core/matrix/sidebar";
import { isOneToOne } from "@/core/room-model";
import type { RoomSummary } from "@/core/types";
import { useRowMenu } from "@/hooks/useRowMenu";
import { useRooms } from "@/stores/rooms";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import { useUi } from "@/stores/ui";
import { RoomAvatar } from "@/components/common/RoomAvatar";
import { UniformTiles } from "@/components/common/tiles";
import { useTheme } from "@/core/theme";
import { folderPickerItems, moveToProfileItems, recentSortItems, renameItems, roomFolderItems, runEdit as run } from "./folder-menus";
import { RowButton, RowLines, RowOptionsButton } from "./RowParts";
import { favoriteRoomItem } from "./favorite-actions";
import { renameTabItems, useTabName } from "./tab-names";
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
    ...(room.membership === "join" ? roomRowAiItems(room.roomId, room.unread) : []),
    ...(room.membership === "join" ? renameTabItems(room.roomId, room.name) : []),
    ...renameItems(room, "Rename for everyone…"),
    {
      label: pinned ? "Unpin" : "Pin to top",
      icon: pinned ? <PinOff size={15} /> : <Pin size={15} />,
      onSelect: () => run(sidebarActions.togglePin(room.roomId)),
    },
    ...favoriteRoomItem(room),
    ...roomFolderItems(room, folders, current, openPicker),
    ...moveToProfileItems(room.workspace, (p) => run(sidebarActions.moveTo(room.roomId, p.id), `Moved to ${p.name}`)),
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
      label: isOneToOne(room.kind) ? "Leave chat" : "Leave conversation",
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
function CompactRow({ room, name, active, unread, onOpen, bind }: { room: RoomSummary; name: string; active: boolean; unread: boolean; onOpen: (roomId: string) => void; bind: object }) {
  const count = room.membership === "invite" ? "!" : room.unread > 9 ? "9+" : String(room.unread);
  return (
    <CompactTile
      active={active}
      label={unread ? `${name}, ${room.unread} unread` : name}
      tooltip={unread ? `${name} · ${room.unread} unread` : name}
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
  // Your name for it, if you gave it one (only you see it).
  const name = useTabName(room.roomId, room.name);
  const menu = useRowMenu(zone === "invite" ? undefined : () => ({ item: { kind: "room", roomId: room.roomId }, label: name }));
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
        <CompactRow room={room} name={name} active={active} unread={unread} onOpen={onOpen} bind={menu.bind} />
      ) : (
        <>
          <RowButton modern={modern} active={active} phone={menu.phone} bind={menu.bind} onClick={() => onOpen(room.roomId)} title={name}>
            {modern ? (
              <UniformTiles.Provider value>
                <RoomAvatar room={room} size={40} />
              </UniformTiles.Provider>
            ) : <NamedIcon name={room.icon} size={20} className="shrink-0 text-accent-icon" />}
            <RowLines name={name} active={active} strong={unread}>
              {room.typingNames.length > 0 ? (
                <span className="text-accent">{modern ? room.previewPlain : room.preview}</span>
              ) : modern ? (
                room.previewPlain
              ) : (
                room.preview
              )}
            </RowLines>
            <RowEnd room={room} active={active} unread={unread} modern={modern} />
          </RowButton>
          <RowOptionsButton name={name} shown={Boolean(menu.anchor || picker)} onOpen={menu.openAt} />
        </>
      )}
      {menu.anchor && <Menu anchor={menu.anchor} items={menuItems(room, () => setPicker(menu.anchor), zone)} onClose={menu.close} align={compact ? "start" : "end"} />}
      {picker && <FolderPicker room={room} anchor={picker} onClose={() => setPicker(null)} />}
    </div>
  );
});
