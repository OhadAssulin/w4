// A room's layout in the UI: the one to draw, and adding an app to it.
import { addArea, singleChatLayout, type RoomLayout } from "@w4/events";
import type { RoomSummary } from "../types";
import { inLayout } from "./layout-names";
import { startEditing, updateDraft, useLayoutEdit } from "@/stores/layout-edit";
import { publishLayout } from "./actions";

/** The layout to draw: yours while you edit it, else the room's. */
export function useRoomLayout(room: RoomSummary | undefined): { layout: RoomLayout | null; editing: boolean } {
  const draft = useLayoutEdit((s) => (room ? s.drafts[room.roomId] : undefined));
  return { layout: draft ?? room?.layout ?? null, editing: Boolean(draft) };
}

/** "Add to the layout" on an app card: into your draft if you're editing, else straight to the room. */
export async function addAppToLayout(room: RoomSummary, appId: string): Promise<void> {
  if (useLayoutEdit.getState().drafts[room.roomId]) return updateDraft(room.roomId, (l) => (inLayout(l, "app", appId) ? l : addArea(l, { kind: "app", ref: appId })));
  const base = room.layout ?? singleChatLayout();
  if (inLayout(base, "app", appId)) return;
  await publishLayout(room.roomId, addArea(base, { kind: "app", ref: appId }));
}

/** "Edit layout": a draft of the room's layout (or just the conversation, to split it). */
export const editLayout = (room: RoomSummary) => startEditing(room.roomId, room.layout);

export { appsOf, areaTitle, hostOf, inLayout, toWebUrl, topicsOf } from "./layout-names";
