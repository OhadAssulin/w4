// Entering and leaving "W4 as <agent>".
import type { AgentRecord } from "@w4/events";
import { agentRooms } from "@/core/perspective";
import { useRooms } from "@/stores/rooms";
import { isPhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";

export function openPerspective(agent: Pick<AgentRecord, "id" | "mxid">, roomId?: string): void {
  // On a phone it opens on the agent's list (one screen at a time); on a desktop, on its latest conversation.
  const first = roomId ?? (isPhone() ? null : (agentRooms(Object.values(useRooms.getState().rooms), agent.mxid)[0]?.roomId ?? null));
  useUi.getState().set({ perspective: { agentId: agent.id, agentMxid: agent.mxid, roomId: first }, modal: null, paletteOpen: false, launcherOpen: false, permissionsOpen: false });
}

export function openPerspectiveRoom(roomId: string | null): void {
  const p = useUi.getState().perspective;
  if (p) useUi.getState().set({ perspective: { ...p, roomId } });
}

/** Back to your own W4, on the agent's page in My agents. */
export function closePerspective(): void {
  const p = useUi.getState().perspective;
  useUi.getState().set({ perspective: null });
  if (p) useUi.getState().go({ type: "store", tab: "mine", agentId: p.agentId });
}
