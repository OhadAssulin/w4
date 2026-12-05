// After you rename your agent (or change its picture): ask it to republish
// them in the conversations where it's yours (it re-reads your choice and sets
// its name there; only its owner may ask).
import { W4, type AgentRefresh } from "@w4/events";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { ownerOf } from "../ownership";
import { mx } from "./client";

/** `renamed`: its old and new name. A conversation named after it (just you and it) takes the new one. */
export async function refreshAgentPersona(agentMxid: string, renamed?: { from: string; to: string }): Promise<void> {
  const me = useSession.getState().userId;
  const rooms = Object.values(useRooms.getState().rooms).filter(
    (r) => r.membership === "join" && r.members.some((m) => m.userId === agentMxid && m.membership === "join") && ownerOf(r, agentMxid, me) === me,
  );
  const content: AgentRefresh = { agent: agentMxid };
  await Promise.all(
    rooms.map(async (r) => {
      await (mx().sendEvent as unknown as (room: string, type: string, c: unknown) => Promise<unknown>)(r.roomId, W4.AGENT_REFRESH, content).catch(() => undefined);
      const solo = r.members.length === 1 && r.members[0]?.userId === agentMxid;
      if (renamed && renamed.from !== renamed.to && solo && r.name === renamed.from) await mx().setRoomName(r.roomId, renamed.to).catch(() => undefined);
    }),
  );
}
