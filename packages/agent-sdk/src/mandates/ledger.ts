// Mandates (room state, with a local fallback when the agent may not write
// state) and the spends recorded under them.
import type { MatrixClient } from "@vector-im/matrix-bot-sdk";
import { Mandate, Spend, W4 } from "@w4/events";
import { JsonFile } from "../util/json-file.js";
import { scanRoom } from "../matrix/history.js";

interface LedgerData {
  /** roomId → mandateId → mandate (used when room state can't be written). */
  mandates: Record<string, Record<string, Mandate>>;
  spends: Record<string, Spend[]>;
  replayed: Record<string, boolean>;
}

/** Pure: room state wins over the local copy unless the local one is newer in lifecycle. */
export function mergeMandates(fromState: Mandate[], local: Mandate[]): Mandate[] {
  const rank: Record<Mandate["status"], number> = { proposed: 0, active: 1, paused: 2, revoked: 3, expired: 3 };
  const out = new Map<string, Mandate>();
  for (const m of local) out.set(m.mandateId, m);
  for (const m of fromState) {
    const l = out.get(m.mandateId);
    out.set(m.mandateId, !l || rank[m.status] >= rank[l.status] ? m : l);
  }
  return [...out.values()];
}

export class MandateLedger {
  private file: JsonFile<LedgerData>;

  constructor(
    path: string,
    private readonly client: () => MatrixClient,
    private readonly owner: () => string,
  ) {
    this.file = new JsonFile(path, { mandates: {}, spends: {}, replayed: {} });
  }

  async mandates(roomId: string): Promise<Mandate[]> {
    let fromState: Mandate[] = [];
    try {
      const state = (await this.client().getRoomState(roomId)) as { type: string; content?: unknown }[];
      fromState = state
        .filter((e) => e.type === W4.MANDATE)
        .map((e) => Mandate.safeParse(e.content))
        .flatMap((r) => (r.success ? [r.data] : []))
        .filter((m) => m.agent === this.owner());
    } catch {
      // fall back to the local copy
    }
    return mergeMandates(fromState, Object.values(this.file.value.mandates[roomId] ?? {}));
  }

  async mandate(roomId: string, mandateId: string): Promise<Mandate | undefined> {
    return (await this.mandates(roomId)).find((m) => m.mandateId === mandateId);
  }

  /** Write the mandate as room state; keep a local copy either way. */
  async publish(roomId: string, mandate: Mandate): Promise<"state" | "local"> {
    this.file.update((d) => {
      (d.mandates[roomId] ??= {})[mandate.mandateId] = mandate;
    });
    try {
      await this.client().sendStateEvent(roomId, W4.MANDATE, mandate.mandateId, mandate);
      return "state";
    } catch {
      return "local"; // e.g. the agent lacks power level for state events
    }
  }

  async spends(roomId: string): Promise<Spend[]> {
    if (!this.file.value.replayed[roomId]) await this.replay(roomId);
    return this.file.value.spends[roomId] ?? [];
  }

  private async replay(roomId: string): Promise<void> {
    const found: Spend[] = [];
    try {
      for await (const ev of scanRoom(this.client(), roomId, { pageSize: 100, maxPages: 5 })) {
        if (ev.type !== W4.SPEND || ev.sender !== this.owner()) continue;
        const s = Spend.safeParse(ev.content);
        if (s.success) found.push(s.data);
      }
    } catch {
      return;
    }
    this.file.update((d) => {
      const known = new Set((d.spends[roomId] ?? []).map((s) => s.spendId));
      d.spends[roomId] = [...(d.spends[roomId] ?? []), ...found.filter((s) => !known.has(s.spendId))];
      d.replayed[roomId] = true;
    });
  }

  addSpend(roomId: string, spend: Spend): void {
    this.file.update((d) => {
      (d.spends[roomId] ??= []).push(spend);
    });
  }

  flush(): void {
    this.file.flush();
  }
}
