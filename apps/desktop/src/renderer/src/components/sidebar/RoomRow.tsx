import { Archive, ArchiveRestore, Briefcase, Check, Ellipsis, LogOut, Pin, PinOff, User, Users } from "lucide-react";
import { memo, useState } from "react";
import type { Workspace } from "@w4/events";
import { NamedIcon } from "@/components/common/Icon";
import { Menu, type MenuItem } from "@/components/common/Menu";
import { listTime } from "@/core/format";
import { leave } from "@/core/matrix/rooms-admin";
import { markRead, sidebarActions } from "@/core/matrix/sidebar";
import type { RoomSummary } from "@/core/types";
import { useUi } from "@/stores/ui";

const WORKSPACE_LABEL: Record<Workspace, string> = { personal: "Personal", work: "Work", community: "Community" };
const WORKSPACE_ICON: Record<Workspace, React.ReactNode> = {
  personal: <User size={15} />,
  work: <Briefcase size={15} />,
  community: <Users size={15} />,
};

function menuItems(room: RoomSummary): MenuItem[] {
  const toast = useUi.getState().toast;
  const run = (p: Promise<unknown>, done?: string) =>
    void p.then(() => done && toast(done)).catch(() => toast("That didn't work. Try again.", "error"));
  const items: MenuItem[] = [
    {
      label: room.pinned ? "Unpin" : "Pin to top",
      icon: room.pinned ? <PinOff size={15} /> : <Pin size={15} />,
      onSelect: () => run(sidebarActions.togglePin(room.roomId)),
    },
    ...(["personal", "work", "community"] as Workspace[])
      .filter((w) => w !== room.workspace)
      .map((w, i) => ({
        label: `Move to ${WORKSPACE_LABEL[w]}`,
        icon: WORKSPACE_ICON[w],
        divider: i === 0,
        onSelect: () => run(sidebarActions.moveTo(room.roomId, w), `Moved to ${WORKSPACE_LABEL[w]}`),
      })),
    { label: "Mark as read", icon: <Check size={15} />, divider: true, onSelect: () => run(markRead(room.roomId)) },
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

interface Props {
  room: RoomSummary;
  active: boolean;
  onOpen: (roomId: string) => void;
}

export const RoomRow = memo(function RoomRow({ room, active, onOpen }: Props) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const unread = room.unread > 0 && !active;
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={() => onOpen(room.roomId)}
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
        <NamedIcon name={room.icon} size={20} className="shrink-0 text-accent-icon" />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[15px] leading-[20px] font-semibold ${active ? "text-accent-strong" : "text-ink"}`}>
            {room.name}
          </span>
          <span className={`block truncate text-[13px] leading-[18px] ${unread ? "font-medium text-ink-2" : "text-muted"}`}>
            {room.typingNames.length > 0 ? <span className="text-accent">{room.preview}</span> : room.preview}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 self-center group-hover:invisible">
          {room.lastEvent && (active || unread) && <span className="text-[13px] text-muted">{listTime(room.lastTs)}</span>}
          {unread && (
            <span className="min-w-[18px] rounded-full bg-accent px-1.5 text-center text-[11px] leading-[18px] font-semibold text-white">
              {room.unread > 9 ? "9+" : room.unread}
            </span>
          )}
          {room.membership === "invite" && <span className="h-2 w-2 rounded-full bg-cta" />}
        </span>
      </button>
      <button
        type="button"
        aria-label={`Options for ${room.name}`}
        title="Options"
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        className={`absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted hover:bg-black/[0.06] hover:text-ink ${
          anchor ? "flex" : "invisible group-hover:visible"
        }`}
      >
        <Ellipsis size={16} />
      </button>
      {anchor && <Menu anchor={anchor} items={menuItems(room)} onClose={() => setAnchor(null)} align="end" />}
    </div>
  );
});
