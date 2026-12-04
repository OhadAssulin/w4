// Agent Store data: catalog, capabilities, installs. Feeds the identity directory.
import { isPaid, type AgentPermissions, type AgentRecord, type ConfigValue, type MyInstall } from "@w4/events";
import { useAgents } from "@/stores/agents";
import { api, errorMessage } from "./api";
import { setAgentDirectory } from "./identity";
import { markAllRooms } from "./matrix/refresh";

const byAgent = (list: MyInstall[]) => Object.fromEntries(list.map((i) => [i.agentId, i]));

export async function loadAgents(): Promise<void> {
  const set = useAgents.getState().set;
  try {
    const [catalog, capabilities, mine, installs] = await Promise.all([
      api.agents(),
      api.capabilities().catch(() => []),
      api.myAgents().catch(() => []),
      api.myInstalls().catch(() => []),
    ]);
    const all = [...catalog, ...mine.filter((m) => !catalog.some((c) => c.id === m.id))];
    setAgentDirectory(all);
    set({ catalog: all, capabilities, installed: mine.map((a) => a.id), installs: byAgent(installs), loaded: true, error: null });
    markAllRooms();
  } catch (err) {
    set({ loaded: true, error: errorMessage(err) });
  }
}

function remember(install: MyInstall): void {
  const s = useAgents.getState();
  s.set({ installs: { ...s.installs, [install.agentId]: install }, installed: [...new Set([...s.installed, install.agentId])] });
}

/**
 * Adds an agent to your agents. Paid agents need `acceptPrice`: the person
 * confirmed the price shown at checkout (the API refuses anything else).
 */
export async function addAgent(agent: AgentRecord, acceptPrice = false): Promise<MyInstall> {
  const p = agent.pricing;
  const accept = acceptPrice && isPaid(p) ? { amount: p.amount ?? 0, currency: p.currency, ...(p.type === "subscription" ? { period: p.period ?? "month" } : {}) } : undefined;
  const res = await api.install(agent.id, accept ? { accept } : {});
  remember(res.install);
  return res.install;
}

/** Removes it (and stops any subscription). */
export async function removeAgent(agentId: string): Promise<void> {
  await api.uninstall(agentId);
  const s = useAgents.getState();
  const installs = { ...s.installs };
  delete installs[agentId];
  s.set({ installs, installed: s.installed.filter((id) => id !== agentId) });
}

/** Kept for callers that only toggle free agents on and off. */
export async function setInstalled(agentId: string, installed: boolean): Promise<void> {
  const agent = useAgents.getState().catalog.find((a) => a.id === agentId);
  if (!installed) return removeAgent(agentId);
  if (agent) await addAgent(agent);
}

export async function saveAgentSettings(agentId: string, settings: Record<string, ConfigValue | null>): Promise<MyInstall> {
  const install = await api.saveSettings(agentId, settings);
  remember(install);
  return install;
}

export async function saveAgentPermissions(agentId: string, permissions: AgentPermissions): Promise<MyInstall> {
  const install = await api.savePermissions(agentId, permissions);
  remember(install);
  return install;
}
