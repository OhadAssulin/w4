// Sending W4's own event types: the SDK only types the spec's, so these take any type and content.
import { mx } from "./client";

/** Sends a timeline event of any type. */
export function sendRaw(roomId: string, type: string, content: unknown): Promise<{ event_id: string }> {
  return (mx().sendEvent as unknown as (r: string, t: string, c: unknown) => Promise<{ event_id: string }>)(roomId, type, content);
}

/** Sets a room state event of any type. */
export function sendStateRaw(roomId: string, type: string, content: unknown, key = ""): Promise<{ event_id: string }> {
  return (mx().sendStateEvent as unknown as (r: string, t: string, c: unknown, k: string) => Promise<{ event_id: string }>)(roomId, type, content, key);
}
