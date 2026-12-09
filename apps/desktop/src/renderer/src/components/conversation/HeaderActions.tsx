// A conversation's title bar, on the right (as a website's): pin it, full screen
// (the window, without W4's sidebar), then the layout and call buttons; on a
// phone, the tab switcher's.
import { FullScreenButton, PinButton } from "@/components/common/TitleBarButtons";
import { CallButtons } from "@/components/calls/CallButtons";
import { EditLayoutButton } from "@/components/layout/EditLayoutButton";
import { sidebarActions } from "@/core/matrix/sidebar";
import type { RoomSummary } from "@/core/types";
import { usePhone } from "@/hooks/usePhone";
import { useRooms } from "@/stores/rooms";
import { runEdit } from "@/components/sidebar/folder-menus";
import { useReadOnly } from "./read-only";
import { TabsButton } from "@/components/switcher/TabsButton";

export function HeaderActions({ room }: { room: RoomSummary }) {
  const readOnly = useReadOnly();
  const phone = usePhone();
  const pinned = useRooms((s) => s.sidebar.pinned.includes(room.roomId));
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1.5">
      {!readOnly && (
        <PinButton
          pinned={pinned}
          label={pinned ? "Unpin this conversation" : "Pin this conversation (to the top of the sidebar)"}
          onToggle={() => runEdit(sidebarActions.togglePin(room.roomId))}
        />
      )}
      {/* A phone is already one screen at a time. */}
      {!phone && <FullScreenButton />}
      <EditLayoutButton room={room} />
      {!readOnly && <CallButtons room={room} />}
      {/* A phone: every open tab, as cards (the tab switcher). */}
      {!readOnly && <TabsButton />}
    </div>
  );
}
