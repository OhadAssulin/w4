// Correlates app tool calls (w4.app.call) with the agent's answers (w4.app.result).
import type { AppResult, ToolResult } from "@w4/events";

export class AppCallTimeout extends Error {
  constructor() {
    super("The agent didn't answer in time. Try again in a moment.");
    this.name = "AppCallTimeout";
  }
}

interface Pending {
  appEventId: string;
  resolve: (r: ToolResult) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class AppCallRegistry {
  private pending = new Map<string, Pending>();
  /** Results that arrived before anyone waited (e.g. very fast agents). */
  private early = new Map<string, ToolResult>();

  constructor(private timeoutMs = 30_000) {}

  wait(callId: string, appEventId: string): Promise<ToolResult> {
    const ready = this.early.get(callId);
    if (ready) {
      this.early.delete(callId);
      return Promise.resolve(ready);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(callId);
        reject(new AppCallTimeout());
      }, this.timeoutMs);
      this.pending.set(callId, { appEventId, resolve, reject, timer });
    });
  }

  /** Feed every w4.app.result seen in the room. Returns true when it resolved a call. */
  handleResult(result: AppResult): boolean {
    const p = this.pending.get(result.callId);
    if (!p) {
      if (this.early.size > 200) this.early.clear();
      this.early.set(result.callId, result.result);
      return false;
    }
    if (p.appEventId !== result.appEventId) return false;
    clearTimeout(p.timer);
    this.pending.delete(result.callId);
    p.resolve(result.result);
    return true;
  }

  fail(callId: string, error: Error): void {
    const p = this.pending.get(callId);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(callId);
    p.reject(error);
  }

  get size(): number {
    return this.pending.size;
  }
}

export function newCallId(): string {
  return `call_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
}
