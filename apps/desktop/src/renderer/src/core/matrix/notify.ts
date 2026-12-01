// Native notifications for messages that arrive while you're elsewhere.
import type { MatrixEvent, Room } from "matrix-js-sdk";
import { useUi } from "@/stores/ui";
import { bridge } from "../config";
import { notificationsEnabled } from "../preferences";
import { previewText } from "../room-model";
import type { LastEvent } from "../types";

const recent = new Set<string>();

export function notifyIfNeeded(room: Room, preview: LastEvent, ev: MatrixEvent): void {
  if (preview.isMine || !notificationsEnabled()) return;
  const id = ev.getId() ?? "";
  if (recent.has(id)) return;
  recent.add(id);
  if (recent.size > 500) recent.clear();
  const ui = useUi.getState();
  const viewing = ui.view.type === "room" && ui.view.roomId === room.roomId;
  if (viewing && ui.focused) return;
  // Skip history that arrived late (older than two minutes).
  if (Date.now() - ev.getTs() > 120_000) return;
  const body = previewText({ ...preview, isMine: false });
  bridge.notify({ title: room.name || "Web4", body, roomId: room.roomId });
}
