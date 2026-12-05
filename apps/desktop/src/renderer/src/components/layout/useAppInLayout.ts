// An app card in a room with a layout: no side panel there, so the card stays in
// the chat; editors can add it to the layout ("In the layout" once it's there).
import { addAppToLayout, inLayout, useRoomLayout } from "@/core/layout/layout-model";
import { useReadOnly } from "@/components/conversation/read-only";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

export function useAppInLayout(roomId: string, appId: string): { layoutRoom: boolean; placed: boolean; add: (() => void) | null } {
  const room = useRooms((s) => s.rooms[roomId]);
  const { layout } = useRoomLayout(room);
  const readOnly = useReadOnly();
  const placed = inLayout(layout, "app", appId);
  const may = Boolean(room?.canEditLayout) && !readOnly && !placed;
  const add = may && room ? () => void addAppToLayout(room, appId).catch(() => useUi.getState().toast("Couldn't add it to the layout. Try again.", "error")) : null;
  return { layoutRoom: layout !== null, placed, add };
}
