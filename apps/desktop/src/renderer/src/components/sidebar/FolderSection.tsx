// A folder in the sidebar: its name (click to open or close it, on this device)
// and its conversations, most recent first. Closed, it still shows the
// conversation you're in, and how many of its conversations are unread.
import { ChevronDown, ChevronRight, Ellipsis, Folder, FolderOpen, Pin } from "lucide-react";
import { memo } from "react";
import { Menu } from "@/components/common/Menu";
import { folderPinKey } from "@/core/pinned-order";
import type { FolderSection as Section } from "@/core/room-model";
import { useRowMenu } from "@/hooks/useRowMenu";
import { useFolderCollapse } from "@/stores/folder-collapse";
import { isDragged, useSidebarDrag } from "@/stores/sidebar-drag";
import { folderItems } from "./folder-menus";
import { useCompact } from "./compact";
import { useTooltip } from "@/components/common/Tooltip";
import { RoomRow } from "./RoomRow";

interface Props {
  section: Section;
  active: string | null;
  onOpen: (roomId: string) => void;
  first: boolean;
  last: boolean;
  /** In Pinned: "Move up/down" moves it there, among everything pinned. */
  pinned?: boolean;
}

export const FolderSection = memo(function FolderSection({ section, active, onOpen, first, last, pinned = false }: Props) {
  const { folder, rooms } = section;
  const closed = useFolderCollapse((s) => s.collapsed.includes(folder.id));
  const toggle = useFolderCollapse((s) => s.toggle);
  const menu = useRowMenu(() => ({ item: { kind: "folder", folderId: folder.id }, label: folder.name }));
  const compact = useCompact();
  const tooltip = useTooltip(compact ? `${folder.name}${closed ? " (closed)" : ""}` : null);
  const dragged = useSidebarDrag((s) => isDragged(s, "folder", folder.id));
  const unread = rooms.filter((r) => r.unread > 0 && r.roomId !== active).length;
  const shown = closed ? rooms.filter((r) => r.roomId === active) : rooms;
  const Chevron = closed ? ChevronRight : ChevronDown;
  const Icon = closed ? Folder : FolderOpen;
  return (
    <div
      role="group"
      aria-label={`${folder.name} folder`}
      data-folder-group={folder.id}
      data-pinned={pinned ? "" : undefined}
      data-pin-key={pinned ? folderPinKey(folder.id) : undefined}
      data-sidebar-row={compact ? undefined : ""}
      className={`relative transition-opacity ${dragged ? "opacity-40" : ""}`}
    >
      <div className="group relative mt-1" data-drop="folder" data-folder={folder.id}>
        {compact ? (
          <button
            type="button"
            onClick={() => toggle(folder.id)}
            {...menu.bind}
            aria-expanded={!closed}
            aria-label={`${folder.name} folder, ${closed ? "closed" : "open"}${unread ? `, ${unread} unread` : ""}`}
            {...tooltip.bind}
            className="relative mx-auto flex h-9 w-[52px] items-center justify-center gap-0.5 rounded-[9px] text-muted hover:bg-hover hover:text-ink"
          >
            <Chevron size={11} className="shrink-0" />
            <Icon size={17} strokeWidth={1.8} className="shrink-0 text-accent-icon" />
            {closed && unread > 0 && <span className="absolute top-0.5 right-1 h-2 w-2 rounded-full bg-accent" />}
            {tooltip.tip}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => toggle(folder.id)}
              {...menu.bind}
              aria-expanded={!closed}
              aria-label={`${folder.name} folder, ${closed ? "closed" : "open"}${unread ? `, ${unread} unread` : ""}`}
              className={`flex h-9 w-full items-center gap-1.5 rounded-[8px] pr-10 pl-[8px] text-left text-[13px] font-semibold text-muted transition-colors hover:bg-hover hover:text-ink ${
                menu.phone ? "select-none [-webkit-touch-callout:none]" : ""
              }`}
            >
              <Chevron size={13} className="shrink-0" />
              <Icon size={15} strokeWidth={1.8} className="shrink-0 text-accent-icon" />
              <span className="min-w-0 truncate">{folder.name}</span>
              {pinned && <Pin size={12} strokeWidth={1.8} className="shrink-0 text-faint" aria-label="Pinned" />}
              <span className="flex-1" />
              {closed && unread > 0 && (
                <span className="min-w-[18px] rounded-full bg-accent px-1.5 text-center text-[11px] leading-[18px] font-semibold text-surface">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={`Options for the ${folder.name} folder`}
              title="Folder options"
              onClick={(e) => menu.openAt(e.currentTarget)}
              className={`absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:bg-hover hover:text-ink ${
                menu.anchor || menu.phone ? "flex" : "invisible group-hover:visible"
              }`}
            >
              <Ellipsis size={16} />
            </button>
          </>
        )}
        {menu.anchor && <Menu anchor={menu.anchor} items={folderItems(folder, rooms, { first, last }, pinned)} onClose={menu.close} align="end" />}
      </div>
      {shown.length > 0 && (
        <div className={compact ? "mx-auto w-[60px] rounded-[12px] bg-hover/60 py-0.5" : "ml-[15px] border-l border-line-soft pl-[6px]"}>
          {shown.map((r) => (
            <RoomRow key={r.roomId} room={r} active={r.roomId === active} onOpen={onOpen} zone="folder" folderId={folder.id} />
          ))}
        </div>
      )}
      {!closed && rooms.length === 0 && !compact && (
        <p className="ml-[15px] border-l border-line-soft py-1.5 pl-[16px] text-[12px] leading-[17px] text-faint" data-drop="folder" data-folder={folder.id}>
          Empty. Drag a conversation here, or use its ⋯ menu{menu.phone ? " (press and hold it)" : ""}.
        </p>
      )}
    </div>
  );
});
