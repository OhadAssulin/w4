// Who is an agent, and how agents present themselves (from the Agent Store registry).
import { isAgentMxid, type AgentRecord } from "@w4/events";

const byMxid = new Map<string, AgentRecord>();

export function setAgentDirectory(records: AgentRecord[]): void {
  for (const r of records) byMxid.set(r.mxid, r);
}

export function agentRecord(mxid: string): AgentRecord | undefined {
  return byMxid.get(mxid);
}

export function isAgent(userId: string): boolean {
  return isAgentMxid(userId) || byMxid.has(userId);
}

/** "@agent-noa:w4.local" → "Noa" when the profile has no display name: its own name, not its type ("Assistant"). */
export function fallbackName(userId: string): string {
  const record = byMxid.get(userId);
  if (record) return record.suggestedNames?.[0] || record.name;
  const local = userId.replace(/^@/, "").split(":")[0] ?? userId;
  const cleaned = local.replace(/^agent-/, "");
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function isFirstPartyAgent(userId: string): boolean {
  const record = byMxid.get(userId);
  if (record) return record.firstParty;
  return isAgentMxid(userId);
}
