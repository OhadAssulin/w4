// Friends, requests, blocks and the realtime social event stream (SSE).
import { SocialEvent } from "@w4/events";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";
import { api, errorMessage } from "./api";
import { bridge } from "./config";
import { maybeMx } from "./matrix/client";
import { invite } from "./matrix/rooms-admin";

export async function loadSocial(): Promise<void> {
  const set = useSocial.getState().set;
  try {
    const [friends, requests, blocks] = await Promise.all([api.friends(), api.requests(), api.blocks().catch(() => [])]);
    const blocked = blocks.map((b) => ("profile" in b ? b.profile : b));
    set({ friends, incoming: requests.incoming, outgoing: requests.outgoing, blocked, loaded: true, error: null });
  } catch (err) {
    set({ loaded: true, error: errorMessage(err) });
  }
}

export function isFriend(userId: string): boolean {
  return useSocial.getState().friends.some((f) => f.profile.userId === userId);
}

let unsubscribe: (() => void) | null = null;

/** The main process holds the SSE connection (with reconnects) and relays each event. */
export function connectSocialEvents(accessToken: string): void {
  disconnectSocialEvents();
  unsubscribe = bridge.api.onEvent((data) => void handle(data));
  bridge.api.openEvents(accessToken);
}

export function disconnectSocialEvents(): void {
  unsubscribe?.();
  unsubscribe = null;
  bridge.api.closeEvents();
}

async function handle(data: string): Promise<void> {
  let parsed;
  try {
    parsed = SocialEvent.safeParse(JSON.parse(data));
  } catch {
    return;
  }
  if (!parsed.success) return;
  const ev = parsed.data;
  const toast = useUi.getState().toast;
  if (ev.type === "friend_request") toast(`${ev.request.from.displayName} wants to connect`);
  if (ev.type === "friend_accepted") toast(`You and ${ev.friend.profile.displayName} are now friends`, "success");
  if (ev.type === "invite_redeemed") {
    // Someone used my invite link for a room: bring them in.
    const room = maybeMx()?.getRoom(ev.roomId);
    if (room?.getMyMembership() === "join") {
      await invite(ev.roomId, [ev.profile.userId]).catch(() => undefined);
      toast(`${ev.profile.displayName} joined through your invite`, "success");
    }
  }
  await loadSocial();
}
