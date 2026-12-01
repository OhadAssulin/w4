// A reply that grows while the agent is still writing: the first chunk is
// posted once there's enough text, then the same message is edited
// (m.replace) at a calm pace. Short answers are sent once, unedited.
import type { ReplyOptions } from "../types.js";

export interface StreamingOptions {
  /** Don't post before this many characters. */
  minChars?: number;
  /** Don't post before this long after the stream started. */
  firstAfterMs?: number;
  /** Minimum time between edits. */
  editEveryMs?: number;
}

interface Poster {
  reply(text: string, opts?: ReplyOptions): Promise<string>;
  edit(eventId: string, text: string, opts?: ReplyOptions): Promise<string>;
}

export class StreamingReply {
  private eventId: string | null = null;
  private latest = "";
  private shown = "";
  private lastSendAt = 0;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly startedAt = Date.now();
  private readonly minChars: number;
  private readonly firstAfterMs: number;
  private readonly editEveryMs: number;
  private finished = false;

  constructor(
    private readonly poster: Poster,
    opts: StreamingOptions = {},
  ) {
    this.minChars = opts.minChars ?? 80;
    this.firstAfterMs = opts.firstAfterMs ?? 1200;
    this.editEveryMs = opts.editEveryMs ?? 1500;
  }

  /** The message id once something was posted. */
  get id(): string | null {
    return this.eventId;
  }

  /** Feed the full text so far (not a delta). Never throws. */
  update(text: string): void {
    if (this.finished) return;
    this.latest = text;
    const now = Date.now();
    if (!this.eventId) {
      if (now - this.startedAt < this.firstAfterMs || text.trim().length < this.minChars || this.lastSendAt) return;
      this.lastSendAt = now;
      this.enqueue(async () => {
        this.eventId = await this.poster.reply(this.latest + " …");
        this.shown = this.latest;
      });
      return;
    }
    if (now - this.lastSendAt < this.editEveryMs || text === this.shown) return;
    this.lastSendAt = now;
    this.enqueue(async () => {
      if (!this.eventId || this.finished) return;
      const snapshot = this.latest;
      await this.poster.edit(this.eventId, snapshot + " …");
      this.shown = snapshot;
    });
  }

  private enqueue(task: () => Promise<void>): void {
    this.chain = this.chain.then(task).catch(() => undefined);
  }

  /** Post / finalize the message with the complete text and options. */
  async finish(text: string, opts: ReplyOptions = {}): Promise<string> {
    this.finished = true;
    await this.chain;
    if (!this.eventId) return this.poster.reply(text, opts);
    await this.poster.edit(this.eventId, text, opts);
    return this.eventId;
  }
}
