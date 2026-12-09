// The inbox turns W4's push events into something an MCP client can pull:
// the agent calls `w4_inbox`, which long-polls until something arrives.

export type InboxItem =
  | {
      kind: "message";
      roomId: string;
      roomName: string;
      eventId: string;
      sender: string;
      senderName: string;
      text: string;
      /** Why the agent should look: direct room, mention, reply, active mode. */
      reason: string;
      /** One of your abilities, if the message invoked it ("@You:shortlist …"): the job, and what was written after it. */
      ability?: { name: string; text: string };
      /** Apps the message refers to with @ (read them with w4_get_app; change your own with w4_revise_app). */
      refs?: { apps: { eventId: string; title: string; agent: string }[] };
      ts: number;
    }
  | {
      kind: "app_request";
      roomId: string;
      roomName: string;
      appEventId: string;
      sender: string;
      senderName: string;
      /** What the person asked from inside the app (w4_ask_agent prompt or tool name). */
      request: string;
      arguments: Record<string, unknown>;
      ts: number;
    }
  | {
      kind: "approval";
      roomId: string;
      requestId: string;
      decision: "approve" | "decline" | "expired";
      title: string;
      ts: number;
    }
  | { kind: "joined"; roomId: string; roomName: string; ts: number };

const MAX_ITEMS = 500;

export class Inbox {
  private items: InboxItem[] = [];
  private waiters: Array<() => void> = [];

  push(item: InboxItem): void {
    this.items.push(item);
    if (this.items.length > MAX_ITEMS) this.items.splice(0, this.items.length - MAX_ITEMS);
    const waiters = this.waiters;
    this.waiters = [];
    for (const wake of waiters) wake();
  }

  get size(): number {
    return this.items.length;
  }

  /** Returns everything queued, waiting up to `waitMs` if the inbox is empty. */
  async take(waitMs: number, max = 50): Promise<InboxItem[]> {
    if (this.items.length === 0 && waitMs > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          this.waiters = this.waiters.filter((w) => w !== wake);
          resolve();
        }, waitMs);
        const wake = () => {
          clearTimeout(timer);
          resolve();
        };
        this.waiters.push(wake);
      });
    }
    return this.items.splice(0, max);
  }
}
