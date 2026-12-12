// Links to a W4 conversation (matrix.to permalinks, w4://room/…) in messages and
// apps open the conversation in place, never a web page. An agent that just
// started a group may hand over its link before the invite has synced here, so
// a missing room gets a few seconds to arrive. Never joins a room for you.
import { parseConversationLink, type ConversationTarget } from "@w4/events";
import { revealInTimeline } from "@/components/conversation/reveal";
import { mx } from "./matrix/client";
import { useRooms } from "@/stores/rooms";
import { useUi } from "@/stores/ui";

const WAIT_FOR_ROOM_MS = 8_000;

/** The conversation a link points at, or null: anything else (a website, a person) isn't ours. */
export const conversationTarget = (href: string): ConversationTarget | null => parseConversationLink(href);

function waitForRoom(roomId: string, ms: number): Promise<boolean> {
  if (useRooms.getState().rooms[roomId]) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      off();
      resolve(false);
    }, ms);
    const off = useRooms.subscribe((s) => {
      if (!s.rooms[roomId]) return;
      clearTimeout(timer);
      off();
      resolve(true);
    });
  });
}

async function roomIdOf(target: ConversationTarget): Promise<string | null> {
  if (target.roomId) return target.roomId;
  if (!target.alias) return null;
  try {
    return (await mx().getRoomIdForAlias(target.alias)).room_id;
  } catch {
    return null;
  }
}

/** Opens the conversation (and scrolls to the message) if you're in it or invited. */
export async function openConversation(target: ConversationTarget, opts: { waitMs?: number } = {}): Promise<boolean> {
  const ui = useUi.getState();
  const roomId = await roomIdOf(target);
  if (!roomId || !(await waitForRoom(roomId, opts.waitMs ?? WAIT_FOR_ROOM_MS))) {
    ui.toast("You're not in that conversation yet");
    return false;
  }
  if (!(ui.view.type === "room" && ui.view.roomId === roomId)) ui.go({ type: "room", roomId });
  if (target.eventId) {
    const eventId = target.eventId;
    setTimeout(() => revealInTimeline(roomId, eventId), 200);
  }
  return true;
}

/** Opens a conversation link; false when it isn't one (the caller handles the URL as usual). */
export function openConversationLink(href: string): boolean {
  const target = conversationTarget(href);
  if (!target) return false;
  void openConversation(target);
  return true;
}
