// "Edit layout" in a conversation's header: for its creator and whoever they let.
import { LayoutDashboard } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { useReadOnly } from "@/components/conversation/read-only";
import { editLayout } from "@/core/layout/layout-model";
import type { RoomSummary } from "@/core/types";
import { useLayoutEdit } from "@/stores/layout-edit";

export function EditLayoutButton({ room }: { room: RoomSummary }) {
  const readOnly = useReadOnly();
  const editing = useLayoutEdit((s) => Boolean(s.drafts[room.roomId]));
  if (readOnly || !room.canEditLayout || editing || room.membership !== "join") return null;
  return (
    <IconButton label="Edit layout" onClick={() => editLayout(room)}>
      <LayoutDashboard size={18} strokeWidth={1.7} />
    </IconButton>
  );
}
