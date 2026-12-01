// Agent Store data: catalog, capabilities, installs. Feeds the identity directory.
import { useAgents } from "@/stores/agents";
import { api, errorMessage } from "./api";
import { setAgentDirectory } from "./identity";
import { markAllRooms } from "./matrix/refresh";

export async function loadAgents(): Promise<void> {
  const set = useAgents.getState().set;
  try {
    const [catalog, capabilities, mine] = await Promise.all([
      api.agents(),
      api.capabilities().catch(() => []),
      api.myAgents().catch(() => []),
    ]);
    const all = [...catalog, ...mine.filter((m) => !catalog.some((c) => c.id === m.id))];
    setAgentDirectory(all);
    set({ catalog: all, capabilities, installed: mine.map((a) => a.id), loaded: true, error: null });
    markAllRooms();
  } catch (err) {
    set({ loaded: true, error: errorMessage(err) });
  }
}

export async function setInstalled(agentId: string, installed: boolean): Promise<void> {
  if (installed) await api.install(agentId);
  else await api.uninstall(agentId);
  const current = useAgents.getState().installed;
  useAgents.getState().set({ installed: installed ? [...new Set([...current, agentId])] : current.filter((id) => id !== agentId) });
}
