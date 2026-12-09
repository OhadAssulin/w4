// Agent Store data: catalog, capabilities, installs. Feeds the identity directory.
import { isPaid, type AgentPermissions, type AgentPersona, type AgentRecord, type ConfigValue, type MyInstall } from "@w4/events";
import { create } from "zustand";
import { useAgents } from "@/stores/agents";
import { api, errorMessage } from "./api";
import { setAgentDirectory } from "./identity";
import { markAllRooms } from "./matrix/refresh";
import { refreshAgentPersona } from "./matrix/agent-persona";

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
  // Yours from now on: under the name (and gender, picture) you chose, or its first suggested name.
  const persona = usePersonaDraft.getState()[agent.id] ?? defaultPersona(agent);
  const res = await api.install(agent.id, { ...(accept ? { accept } : {}), persona });
  remember(res.install);
  return res.install;
}

/**
 * Switches one of an agent's abilities on or off for you. A paid one you haven't
 * bought needs `acceptPrice`: you confirmed the price shown (the API refuses anything else).
 */
export async function setAbility(agent: AgentRecord, name: string, enabled: boolean, acceptPrice = false): Promise<MyInstall> {
  const p = agent.abilities.find((a) => a.name === name)?.pricing;
  const accept = acceptPrice && p && isPaid(p) ? { amount: p.amount ?? 0, currency: p.currency, ...(p.type === "subscription" ? { period: p.period ?? "month" } : {}) } : undefined;
  const install = await api.setAbility(agent.id, name, { enabled, ...(accept ? { accept } : {}) });
  remember(install);
  return install;
}

/** The name, gender and picture you're about to give an agent (the store's form), by agent id. */
export const usePersonaDraft = create<Record<string, AgentPersona>>(() => ({}));

/** Without a choice: its first suggested name ("Haring" for an Artist). */
export function defaultPersona(agent: Pick<AgentRecord, "suggestedNames">): AgentPersona {
  const name = agent.suggestedNames?.[0];
  return name ? { name } : {};
}

/** What you call this agent (the name you gave it, or the one you're about to), else its own name; its type only if it has none. */
export function myNameFor(agent: Pick<AgentRecord, "id" | "name" | "suggestedNames">): string {
  const install = useAgents.getState().installs[agent.id];
  if (install) return install.persona?.name || defaultPersona(agent).name || agent.name;
  return usePersonaDraft.getState()[agent.id]?.name?.trim() || defaultPersona(agent).name || agent.name;
}

/** myNameFor, as a hook: follows the name you give it (or are typing for it). */
export function useMyNameFor(agent: Pick<AgentRecord, "id" | "name" | "suggestedNames"> | undefined): string {
  useAgents((s) => (agent ? s.installs[agent.id]?.persona?.name : undefined));
  usePersonaDraft((s) => (agent ? s[agent.id]?.name : undefined));
  return agent ? myNameFor(agent) : "";
}

/** By its Matrix id (the go-to agent, a mention…): your name for it, else `fallback`. */
export function myNameForMxid(mxid: string, fallback: string): string {
  const rec = useAgents.getState().catalog.find((a) => a.mxid === mxid);
  return rec ? myNameFor(rec) : fallback;
}

/** Your agent's name, gender and picture: saved, then shown where it takes part for you. */
export async function savePersona(agent: Pick<AgentRecord, "id" | "mxid" | "name">, persona: AgentPersona): Promise<MyInstall> {
  const before = useAgents.getState().installs[agent.id]?.persona?.name || agent.name;
  const install = await api.savePersona(agent.id, persona);
  remember(install);
  await refreshAgentPersona(agent.mxid, { from: before, to: install.persona.name || agent.name }).catch(() => undefined);
  return install;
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
