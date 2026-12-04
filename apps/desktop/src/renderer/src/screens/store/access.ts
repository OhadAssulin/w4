// Getting access to an agent before using it: free ones are added on the
// spot, paid ones go through checkout first. Then the action continues.
import { isPaid, type AgentRecord } from "@w4/events";
import { addAgent } from "@/core/agents";
import { makeGoToAgent } from "@/core/go-to-agent";
import { useAgents } from "@/stores/agents";
import { useSession } from "@/stores/session";
import { useUi, type AccessNext } from "@/stores/ui";
import { startWithAgent } from "./agent-actions";

export const isOwn = (agent: AgentRecord) => agent.ownerId !== null && agent.ownerId === useSession.getState().userId;
export const hasAccess = (agent: AgentRecord) => isOwn(agent) || Boolean(useAgents.getState().installs[agent.id]);
/** Paid, and you haven't added it yet. */
export const needsCheckout = (agent: AgentRecord) => isPaid(agent.pricing) && !hasAccess(agent);

/**
 * Before inviting agents somewhere: if one is paid and not yet added, open
 * its checkout instead and return true (the caller stops).
 */
export function checkoutFirst(userIds: string[], next: AccessNext = "configure"): boolean {
  const catalog = useAgents.getState().catalog;
  const paid = userIds.map((id) => catalog.find((a) => a.mxid === id)).find((a): a is AgentRecord => Boolean(a && needsCheckout(a)));
  if (!paid) return false;
  useUi.getState().toast(`${paid.name} costs ${paid.pricing.label}. Add it first, then invite it.`);
  useUi.getState().set({ modal: { type: "checkout", agentId: paid.id, next } });
  return true;
}

/** Runs what the person asked for once they have the agent. */
export async function continueWith(agent: AgentRecord, next: AccessNext, prompt?: string): Promise<void> {
  const ui = useUi.getState();
  if (next === "start") await startWithAgent(agent, prompt);
  else if (next === "goto") {
    const roomId = await makeGoToAgent(agent);
    ui.toast(`${agent.name} is your go-to agent`, "success");
    ui.go({ type: "room", roomId });
  } else if (next === "add-to") ui.set({ modal: { type: "add-agent-to-room", agentMxid: agent.mxid } });
  else ui.go({ type: "store", tab: "mine", agentId: agent.id });
}

/**
 * Makes sure you have the agent, then continues. Paid agents open checkout
 * (which continues after payment); free ones are added quietly.
 * Returns false when checkout took over.
 */
export async function withAccess(agent: AgentRecord, next: AccessNext, prompt?: string): Promise<boolean> {
  if (needsCheckout(agent)) {
    useUi.getState().set({ modal: { type: "checkout", agentId: agent.id, next, ...(prompt ? { prompt } : {}) } });
    return false;
  }
  if (!hasAccess(agent)) await addAgent(agent);
  await continueWith(agent, next, prompt);
  return true;
}
