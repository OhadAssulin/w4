// Waiting for a person's decision on a w4.approval.request. Only the
// designated approver can answer; pending requests survive restarts.
import { ApprovalResponse } from "@w4/events";
import type { ApprovalOutcome } from "../types.js";
import type { Logger } from "../log.js";
import { JsonFile } from "../util/json-file.js";

export interface PendingApproval {
  requestId: string;
  roomId: string;
  approver: string;
  kind: string;
  title?: string;
  mandateId?: string;
  expiresAt: number;
}

export interface ApprovalEvent {
  roomId: string;
  sender: string;
  eventId: string;
  content: unknown;
}

export class ApprovalBroker {
  private waiters = new Map<string, (o: ApprovalOutcome) => void>();
  private file: JsonFile<{ pending: Record<string, PendingApproval>; approved: Record<string, { kind: string; at: number }> }>;

  constructor(
    path: string,
    private readonly log: Logger,
  ) {
    this.file = new JsonFile(path, { pending: {}, approved: {} });
  }

  register(p: PendingApproval): Promise<ApprovalOutcome> {
    this.file.update((d) => {
      d.pending[p.requestId] = p;
    });
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.settle(p.requestId, { requestId: p.requestId, status: "expired" }), Math.max(0, p.expiresAt - Date.now()));
      timer.unref?.();
      this.waiters.set(p.requestId, (o) => {
        clearTimeout(timer);
        resolve(o);
      });
    });
  }

  pending(requestId: string): PendingApproval | undefined {
    return this.file.value.pending[requestId];
  }

  /** True if the approver approved this request (e.g. a purchase above the per-purchase limit). */
  wasApproved(requestId: string): boolean {
    return !!this.file.value.approved[requestId];
  }

  /** Settle a request (resolves the waiting requestApproval promise, if any in this process). */
  settle(requestId: string, outcome: ApprovalOutcome): void {
    this.file.update((d) => {
      const req = d.pending[requestId];
      if (req && outcome.status === "approved") d.approved[requestId] = { kind: req.kind, at: Date.now() };
      delete d.pending[requestId];
    });
    const waiter = this.waiters.get(requestId);
    this.waiters.delete(requestId);
    waiter?.(outcome);
  }

  /**
   * Match a w4.approval.response to a pending request. Returns the outcome
   * plus the request it answers, or null if it must be ignored. Call
   * settle() once side effects (e.g. activating a mandate) are done.
   */
  match(ev: ApprovalEvent): { outcome: ApprovalOutcome; request: PendingApproval } | null {
    const parsed = ApprovalResponse.safeParse(ev.content);
    if (!parsed.success) return null;
    const request = this.pending(parsed.data.requestId);
    if (!request) return null;
    if (request.roomId !== ev.roomId) return null;
    if (ev.sender !== request.approver) {
      this.log.warn("ignored approval from someone who is not the approver", { requestId: request.requestId, sender: ev.sender });
      return null;
    }
    // v1: Matrix E2EE authenticates the sender's device; cross-signing
    // verification of that device is not enforced yet.
    const outcome: ApprovalOutcome = {
      requestId: request.requestId,
      status: parsed.data.decision === "approve" ? "approved" : "declined",
      note: parsed.data.note,
      by: ev.sender,
      responseEventId: ev.eventId,
    };
    return { outcome, request };
  }

  flush(): void {
    this.file.flush();
  }
}
