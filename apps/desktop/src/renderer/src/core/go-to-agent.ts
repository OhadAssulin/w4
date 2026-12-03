// Your go-to agent: the one you picked (at onboarding or from the Agent
// Store) to live in its own private chat, where "Ask…" in ⌘K, ⌘T and Home
// sends things. W4 has no built-in agent: it's whichever one you chose.
import type { AgentRecord } from "@w4/events";
import { useAgents } from "@/stores/agents";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { setInstalled } from "./agents";
import { api, errorMessage } from "./api";
import { agentRecord } from "./identity";
import { sendText } from "./matrix/messages";
import { ensureDm } from "./matrix/rooms-admin";
import { sidebarActions } from "./matrix/sidebar";

export interface GoToAgent {
  roomId: string;
  mxid: string;
  name: string;
}

export function goToAgent(): GoToAgent | null {
  const roomId = useSession.getState().me?.personalAgentRoomId;
  const room = roomId ? useRooms.getState().rooms[roomId] : undefined;
  if (!roomId || !room || room.membership !== "join" || !room.dmUserId) return null;
  return { roomId, mxid: room.dmUserId, name: agentRecord(room.dmUserId)?.name ?? room.name };
}

/** React flavour, for labels. */
export function useGoToAgent(): GoToAgent | null {
  useSession((s) => s.me?.personalAgentRoomId);
  useRooms((s) => s.rooms);
  useAgents((s) => s.catalog);
  return goToAgent();
}

/** Adds the agent, opens (or creates) your private chat with it, pins it and remembers it as your go-to. */
export async function makeGoToAgent(agent: AgentRecord): Promise<string> {
  await setInstalled(agent.id, true).catch(() => undefined);
  const { roomId } = await ensureDm(agent.mxid);
  await sidebarActions.pin(roomId).catch(() => undefined);
  const me = await api.onboarded(roomId).catch(() => null);
  const session = useSession.getState();
  if (session.me) session.set({ me: { ...session.me, ...(me && typeof me === "object" ? me : {}), personalAgentRoomId: roomId } });
  return roomId;
}

/** Opens your go-to agent's chat, or the Agent Store to pick one. */
export function openGoToAgent(): string | null {
  const agent = goToAgent();
  if (!agent) {
    useUi.getState().go({ type: "store" });
    useUi.getState().toast("Pick an agent to be your go-to: open one and choose “Make my go-to agent”.");
    return null;
  }
  useUi.getState().go({ type: "room", roomId: agent.roomId });
  return agent.roomId;
}

export async function askGoToAgent(question: string): Promise<void> {
  const roomId = openGoToAgent();
  if (!roomId || !question.trim()) return;
  try {
    await sendText(roomId, question.trim());
  } catch (err) {
    useUi.getState().toast(errorMessage(err), "error");
  }
}
