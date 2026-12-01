// Messages the user has sent that haven't reached the server yet.
// matrix-js-sdk shows a local echo immediately, then encrypts, shares the
// room key with every device in the room and sends. Quitting in between
// would silently drop the message, so quit waits for this to drain.
import { EventStatus, type MatrixEvent } from "matrix-js-sdk";
import { maybeMx } from "./client";

const IN_FLIGHT = new Set<EventStatus | null>([EventStatus.ENCRYPTING, EventStatus.QUEUED, EventStatus.SENDING]);

function isInFlight(ev: MatrixEvent): boolean {
  return IN_FLIGHT.has(ev.status);
}

/** Number of the user's events still being encrypted or sent. */
export function pendingSendCount(): number {
  const client = maybeMx();
  if (!client) return 0;
  let count = 0;
  // The client uses chronological pending-event ordering, so unsent events
  // live in the live timeline (getPendingEvents() is only for "detached").
  for (const room of client.getRooms()) {
    for (const ev of room.getLiveTimeline().getEvents()) if (isInFlight(ev)) count++;
  }
  return count;
}

/** Resolves when every in-flight send has finished, or after `timeoutMs`. Returns what's left. */
export async function flushPendingSends(timeoutMs = 9_000): Promise<number> {
  const until = Date.now() + timeoutMs;
  while (pendingSendCount() > 0 && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 100));
  }
  return pendingSendCount();
}
