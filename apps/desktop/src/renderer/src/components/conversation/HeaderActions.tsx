// A conversation's title bar, on the right (as a website's): pin it, full screen
// (the window, without W4's sidebar), then the layout and call buttons.
import { Maximize2, Minimize2, Pin } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { CallButtons } from "@/components/calls/CallButtons";
import { EditLayoutButton } from "@/components/layout/EditLayoutButton";
import { enterFullScreen, exitFullScreen } from "@/core/fullscreen";
import { sidebarActions } from "@/core/matrix/sidebar";
import type { RoomSummary } from "@/core/types";
import { usePhone } from "@/hooks/usePhone";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";
import { runEdit } from "@/components/sidebar/folder-menus";
import { useReadOnly } from "./read-only";

export function HeaderActions({ room }: { room: RoomSummary }) {
  const readOnly = useReadOnly();
  const phone = usePhone();
  const pinned = useRooms((s) => s.sidebar.pinned.includes(room.roomId));
  const immersive = useUi((s) => s.immersive);
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1.5">
      {!readOnly && (
        <IconButton
          label={pinned ? "Unpin this conversation" : "Pin this conversation (to the top of the sidebar)"}
          active={pinned}
          onClick={() => runEdit(sidebarActions.togglePin(room.roomId))}
          className="no-drag h-9 w-9"
        >
          <Pin size={19} strokeWidth={1.6} className={pinned ? "fill-current" : ""} />
        </IconButton>
      )}
      {/* A phone is already one screen at a time. */}
      {!phone && (
        <IconButton label={immersive ? "Leave full screen (Esc)" : "Full screen (Esc to leave)"} active={immersive} onClick={immersive ? exitFullScreen : enterFullScreen} className="no-drag h-9 w-9">
          {immersive ? <Minimize2 size={18} strokeWidth={1.7} /> : <Maximize2 size={18} strokeWidth={1.7} />}
        </IconButton>
      )}
      <EditLayoutButton room={room} />
      {!readOnly && <CallButtons room={room} />}
    </div>
  );
}
