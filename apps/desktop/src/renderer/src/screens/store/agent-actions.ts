// Store actions shared by cards and the details sheet.
import type { AgentRecord, AgentScope } from "@w4/events";
import { createRoom, ensureDm } from "@/core/matrix/rooms-admin";
import { sendText } from "@/core/matrix/messages";
import { useUi } from "@/stores/ui";

export const CATEGORY_LABEL: Record<AgentRecord["category"], string> = {
  personal: "Personal",
  work: "Work",
  community: "Community",
  shopping: "Shopping",
  research: "Research",
  planning: "Planning",
  developer: "Developer",
};

export const SCOPE_LABEL: Record<AgentScope, string> = {
  read_conversation: "Read the conversations you invite it to",
  post_messages: "Send messages",
  post_apps: "Share interactive apps",
  request_approvals: "Ask you to approve purchases or access",
  spend: "Spend within a budget you approve",
};

/** The personal agent every account gets: it lives in its own DM. */
export function isPersonalAgent(agent: AgentRecord): boolean {
  return agent.firstParty && agent.id === "scout";
}

/** "Manage" for agents you already have (installed, yours, or your personal agent). */
export function isManaged(agent: AgentRecord, installed: string[], me: string | null): boolean {
  return installed.includes(agent.id) || (me !== null && agent.ownerId === me) || isPersonalAgent(agent);
}

export function trustLine(agent: AgentRecord): string {
  if (agent.runtime.type === "sdk") return "Runs on the developer's own servers with its own encryption keys. Web4 can't read its conversations.";
  if (agent.runtime.type === "webhook")
    return "Web4 relays conversations it's in to the developer's server, so both Web4 and the developer can read them.";
  if (agent.runtime.type === "mcp") return "Connects through the Web4 MCP server from the developer's own tools.";
  return "Run by Web4 — Web4 can read the conversations it's in.";
}

/** Opens (or creates) a conversation with the agent, optionally sending a first prompt. */
export async function startWithAgent(agent: AgentRecord, prompt?: string): Promise<string> {
  const roomId = isPersonalAgent(agent)
    ? (await ensureDm(agent.mxid)).roomId
    : await createRoom({ name: agent.name, meta: { kind: "activity", icon: "sparkles" }, invite: [agent.mxid] });
  useUi.getState().go({ type: "room", roomId });
  if (prompt) {
    const text = isPersonalAgent(agent) ? prompt : `@${agent.name} ${prompt}`;
    await sendText(roomId, text, isPersonalAgent(agent) ? [] : [{ userId: agent.mxid, name: agent.name, isAgent: true }]);
  }
  return roomId;
}
