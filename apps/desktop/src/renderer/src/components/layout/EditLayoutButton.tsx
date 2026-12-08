// "Edit layout" in a conversation's header: for its creator and whoever they let.
import { useUi } from "@/stores/ui";
import { LayoutDashboard, RotateCcw } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { useReadOnly } from "@/components/conversation/read-only";
import { editLayout } from "@/core/layout/layout-model";
import type { RoomSummary } from "@/core/types";
import { useLayoutEdit } from "@/stores/layout-edit";
import { useSession } from "@/stores/session";
import { resetLocalSizes, useLayoutSizes } from "@/stores/layout-sizes";

/** Names of who can change the layout ("Alex and Dana", "you"). */
function editorNames(room: RoomSummary, me: string | null): string {
  const names = room.layoutEditors.map((id) => (id === me ? "you" : (room.members.find((m) => m.userId === id)?.name ?? "someone")));
  return names.length <= 1 ? (names[0] ?? "nobody") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** You dragged the dividers: back to the sizes the room's layout sets. */
function ResetSizes({ room }: { room: RoomSummary }) {
  const mine = useLayoutSizes((s) => Object.keys(s.byRoom[room.roomId] ?? {}).length > 0);
  if (!mine || !room.layout) return null;
  return (
    <IconButton label="Reset sizes" onClick={() => resetLocalSizes(room.roomId)}>
      <RotateCcw size={16} strokeWidth={1.7} />
    </IconButton>
  );
}

export function EditLayoutButton({ room }: { room: RoomSummary }) {
  return (
    <>
      <ResetSizes room={room} />
      <LayoutControl room={room} />
    </>
  );
}

function LayoutControl({ room }: { room: RoomSummary }) {
  const readOnly = useReadOnly();
  const editing = useLayoutEdit((s) => Boolean(s.drafts[room.roomId]));
  const me = useSession((s) => s.userId);
  if (room.membership !== "join" || editing) return null;
  // Not yours to change: who can, on hover.
  if (!room.canEditLayout || readOnly) {
    if (!room.layout) return null;
    const who = `Only ${editorNames(room, me)} can change the layout`;
    // On hover, or tapped (a phone has no hover): who can.
    return (
      <span role="img" aria-label={who} title={who} onClick={() => useUi.getState().toast(who)} className="flex h-8 w-8 items-center justify-center text-faint">
        <LayoutDashboard size={17} strokeWidth={1.6} />
      </span>
    );
  }
  return (
    <IconButton label="Edit layout" title={`Edit layout · ${editorNames(room, me)} can change it`} onClick={() => editLayout(room)}>
      <LayoutDashboard size={18} strokeWidth={1.7} />
    </IconButton>
  );
}
