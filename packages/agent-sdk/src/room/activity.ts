// Live activity ("Searching the web…") for the people in a room. Encrypted with
// the room's Megolm session, so only members can read it, and sent as to-device
// messages, so it never lands in the room's history. Coalesced to a few updates
// a second per room.
import { W4, type AgentActivity } from "@w4/events";
import type { AgentCore } from "../core.js";
import { errorText } from "../log.js";

const MIN_INTERVAL_MS = 350;

interface Pending {
  activity: AgentActivity;
  timer: NodeJS.Timeout | null;
  lastSent: number;
  sending: Promise<void> | null;
}

export class ActivityBroadcaster {
  private readonly rooms = new Map<string, Pending>();

  constructor(private readonly core: AgentCore) {}

  /** Latest wins: rapid updates collapse into one send. */
  set(roomId: string, activity: AgentActivity): void {
    const p = this.rooms.get(roomId) ?? { activity, timer: null, lastSent: 0, sending: null };
    p.activity = activity;
    this.rooms.set(roomId, p);
    if (p.timer) return;
    const wait = Math.max(0, p.lastSent + MIN_INTERVAL_MS - Date.now());
    p.timer = setTimeout(() => {
      p.timer = null;
      p.lastSent = Date.now();
      p.sending = this.send(roomId, p.activity).finally(() => (p.sending = null));
    }, wait);
  }

  private async send(roomId: string, activity: AgentActivity): Promise<void> {
    const { client, log, userId } = this.core;
    try {
      const info = await this.core.rooms.info(roomId);
      // Without encryption the server would read it: activity is only for encrypted rooms.
      if (!info.isEncrypted || !client.crypto) return;
      const people = info.members.filter((m) => m.membership === "join" && !m.isAgent && m.userId !== userId);
      if (!people.length) return;
      const encrypted = await client.crypto.encryptRoomEvent(roomId, W4.ACTIVITY, activity);
      const content = { room_id: roomId, encrypted };
      await client.sendToDevices(W4.AGENT_ACTIVITY, Object.fromEntries(people.map((m) => [m.userId, { "*": content }])));
    } catch (err) {
      log.debug("activity not sent", { room: roomId, error: errorText(err) });
    }
  }
}
