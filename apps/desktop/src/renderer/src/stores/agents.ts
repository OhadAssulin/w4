import type { AgentRecord, CapabilityManifest } from "@w4/events";
import { create } from "zustand";

interface AgentsState {
  catalog: AgentRecord[];
  capabilities: CapabilityManifest[];
  installed: string[];
  loaded: boolean;
  error: string | null;
  set: (patch: Partial<Omit<AgentsState, "set">>) => void;
}

export const useAgents = create<AgentsState>((set) => ({
  catalog: [],
  capabilities: [],
  installed: [],
  loaded: false,
  error: null,
  set: (patch) => set(patch),
}));

export function agentByMxid(state: AgentsState, mxid: string): AgentRecord | undefined {
  return state.catalog.find((a) => a.mxid === mxid);
}
