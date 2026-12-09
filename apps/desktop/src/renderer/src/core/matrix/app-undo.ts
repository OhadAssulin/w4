// Undo on a changed app: asks its agent (the card's sender) to put back the
// version the one on screen came from. The agent does it itself, no model.
import { W4, type AppUndo } from "@w4/events";
import { newCallId } from "../app-calls";
import { sendRaw } from "./raw";

export async function requestUndo(roomId: string, appEventId: string, agent: string, revision: number): Promise<void> {
  const content: AppUndo = { appEventId, agent, revision, requestId: newCallId() };
  await sendRaw(roomId, W4.APP_UNDO, content as unknown as Record<string, unknown>);
}
