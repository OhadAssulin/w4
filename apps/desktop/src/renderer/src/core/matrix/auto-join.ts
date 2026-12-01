// Invites from friends join automatically, like a messenger. Others wait in "Invites".
import type { MatrixClient, Room } from "matrix-js-sdk";
import { useSocial } from "@/stores/social";

const attempted = new Set<string>();

function inviterOf(room: Room, me: string): string | null {
  return room.getMember(me)?.events.member?.getSender() ?? null;
}

export function autoJoinFriendInvites(client: MatrixClient): void {
  const friends = new Set(useSocial.getState().friends.map((f) => f.profile.userId));
  const me = client.getSafeUserId();
  for (const room of client.getRooms()) {
    if (room.getMyMembership() !== "invite" || attempted.has(room.roomId)) continue;
    const inviter = inviterOf(room, me);
    if (!inviter || !friends.has(inviter)) continue;
    attempted.add(room.roomId);
    void client.joinRoom(room.roomId).catch(() => attempted.delete(room.roomId));
  }
}

export function watchFriendInvites(client: MatrixClient): () => void {
  return useSocial.subscribe((s, p) => {
    if (s.friends !== p.friends) autoJoinFriendInvites(client);
  });
}
