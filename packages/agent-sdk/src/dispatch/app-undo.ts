// w4.app.undo: someone in the room chose Undo on one of this agent's apps. The
// SDK puts back the previous version itself (no model): the same app, where it
// is, with people's state kept.
import { AppUndo } from "@w4/events";
import type { AgentCore } from "../core.js";
import type { RawEvent } from "../matrix/history.js";
import { RoomHandle } from "../room/handle.js";
import { AppChangeError, undoApp } from "../room/app-changes.js";

const MAX_REQUEST_AGE_MS = 2 * 60_000;

export async function handleUndo(core: AgentCore, roomId: string, ev: RawEvent): Promise<void> {
  const parsed = AppUndo.safeParse(ev.content);
  if (!parsed.success || parsed.data.agent !== core.userId) return;
  if (Date.now() - ev.origin_server_ts > MAX_REQUEST_AGE_MS) return;
  const member = await core.rooms.member(roomId, ev.sender);
  if (member.membership !== undefined && member.membership !== "join") return;
  const handle = new RoomHandle(core, roomId);
  try {
    const done = await undoApp(handle, core, parsed.data.appEventId, { revision: parsed.data.revision, by: ev.sender });
    if (!done) core.log.info("undo skipped: the app changed again, or there's nothing to undo", { room: roomId, app: parsed.data.appEventId });
  } catch (err) {
    if (err instanceof AppChangeError) core.log.info("undo refused", { room: roomId, error: err.message });
    else throw err;
  }
}
