// A room's layout, from the agent's side (docs/plan/room-layouts.md). An agent
// changes it only with the permission its owner (or the room's creator) gave it;
// the homeserver refuses it otherwise, and so does this, before asking.
import { addArea, layoutProblem, removeArea, W4, type LayoutArea, type RoomLayout } from "@w4/events";
import type { AgentCore } from "../core.js";

export class LayoutPermissionError extends Error {
  constructor() {
    super("This agent may not change this room's layout (its owner can give it the permission).");
    this.name = "LayoutPermissionError";
  }
}

async function writable(core: AgentCore, roomId: string): Promise<RoomLayout | null> {
  const info = await core.rooms.info(roomId);
  if (!info.canEditLayout) throw new LayoutPermissionError();
  return info.layout;
}

/** Replaces the room's layout (everyone sees it at once). */
export async function setRoomLayout(core: AgentCore, roomId: string, layout: RoomLayout): Promise<void> {
  await writable(core, roomId);
  const problem = layoutProblem(layout);
  if (problem) throw new Error(`That layout isn't allowed: ${problem}.`);
  await core.client.sendStateEvent(roomId, W4.LAYOUT, "", layout as unknown as Record<string, unknown>);
  core.rooms.invalidate(roomId);
}

/**
 * Adds an area beside the others. Only to a room that already has a layout (an
 * agent doesn't split a conversation nobody asked to split). False when there's
 * no layout, it's already there, or it doesn't fit.
 */
export async function addToRoomLayout(core: AgentCore, roomId: string, area: Pick<LayoutArea, "kind" | "ref">): Promise<boolean> {
  const layout = await writable(core, roomId);
  if (!layout) return false;
  if (area.ref && JSON.stringify(layout.root).includes(JSON.stringify(area.ref))) return false;
  const next = addArea(layout, area);
  if (layoutProblem(next)) return false;
  await setRoomLayout(core, roomId, next);
  return true;
}

export async function removeFromRoomLayout(core: AgentCore, roomId: string, areaId: string): Promise<void> {
  const layout = await writable(core, roomId);
  if (layout) await setRoomLayout(core, roomId, removeArea(layout, areaId));
}
