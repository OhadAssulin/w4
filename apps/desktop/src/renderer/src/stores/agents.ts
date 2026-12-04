import type { AgentRecord, CapabilityManifest, MyInstall } from "@w4/events";
import { create } from "zustand";

interface AgentsState {
  catalog: AgentRecord[];
  capabilities: CapabilityManifest[];
  installed: string[];
  /** Your installs by agent id: plan, settings, permissions. */
  installs: Record<string, MyInstall>;
  loaded: boolean;
  error: string | null;
  set: (patch: Partial<Omit<AgentsState, "set">>) => void;
}

export const useAgents = create<AgentsState>((set) => ({
  catalog: [],
  capabilities: [],
  installed: [],
  installs: {},
  loaded: false,
  error: null,
  set: (patch) => set(patch),
}));

export function agentByMxid(state: AgentsState, mxid: string): AgentRecord | undefined {
  return state.catalog.find((a) => a.mxid === mxid);
}
