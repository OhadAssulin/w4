import { scoutMxid } from "@/core/config";
import { dmRoomFor } from "@/core/matrix/engine";
import { sendText } from "@/core/matrix/messages";
import { ensureDm } from "@/core/matrix/rooms-admin";
import { sidebarActions } from "@/core/matrix/sidebar";
import { useRooms } from "@/stores/rooms";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

/** Opens (or creates) the personal agent DM and returns its room id. */
export async function openScout(): Promise<string | null> {
  const s = useSession.getState();
  if (!s.userId) return null;
  const mxid = scoutMxid(s.userId);
  const known = s.me?.personalAgentRoomId;
  let roomId = known && useRooms.getState().rooms[known] ? known : dmRoomFor(mxid);
  try {
    if (!roomId) {
      roomId = (await ensureDm(mxid)).roomId;
      void sidebarActions.pin(roomId).catch(() => undefined);
    }
    useUi.getState().go({ type: "room", roomId });
    return roomId;
  } catch {
    useUi.getState().toast("Couldn't reach Scout right now.", "error");
    return null;
  }
}

export async function askScout(query: string): Promise<void> {
  const roomId = await openScout();
  if (roomId && query.trim()) await sendText(roomId, query.trim());
}
