// Agents' listings by mxid, for their abilities in the @ menu. The catalog has
// public agents; anyone else's (a private agent someone added) is fetched once by
// mxid. Each is fetched again when it joins a room you're in, and at most every
// 10 minutes while a room with it is open, so newly published abilities show.
import type { AgentRecord } from "@w4/events";
import { create } from "zustand";
import { useAgents } from "@/stores/agents";
import { due } from "./agent-refresh";
import { api } from "./api";

export { REFRESH_MS } from "./agent-refresh";

interface RecordsState {
  byMxid: Record<string, AgentRecord>;
  set: (mxid: string, record: AgentRecord) => void;
}

export const useAgentRecords = create<RecordsState>((set) => ({
  byMxid: {},
  set: (mxid, record) => set((s) => ({ byMxid: { ...s.byMxid, [mxid]: record } })),
}));

const fetchedAt = new Map<string, number>();
const inFlight = new Set<string>();

/** Fetches the listings that are due (all of `mxids` with `force`, e.g. one just joined). */
export function refreshAgentRecords(mxids: string[], force = false): void {
  const now = Date.now();
  for (const mxid of mxids) {
    if (inFlight.has(mxid) || !due(mxid, fetchedAt, now, force)) continue;
    inFlight.add(mxid);
    fetchedAt.set(mxid, now);
    api
      .agentByMxid(mxid)
      .then((r) => useAgentRecords.getState().set(mxid, r))
      .catch(() => undefined)
      .finally(() => inFlight.delete(mxid));
  }
}

/** The freshest listing we have for an agent: fetched by mxid, else the catalog's. */
export function agentListing(mxid: string): AgentRecord | undefined {
  return useAgentRecords.getState().byMxid[mxid] ?? useAgents.getState().catalog.find((a) => a.mxid === mxid);
}
