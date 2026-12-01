// Agent and capability rows, and their public / owner / internal projections.
import {
  agentIdFromMxid,
  agentLocalpart,
  type AgentManifest,
  type AgentRecord,
  type CapabilityManifest,
  type Profile,
} from "@w4/events";
import type { Queryable } from "../db/connection.js";

export interface AgentRow {
  id: string;
  manifest: AgentManifest;
  owner_id: string | null;
  owner_user_id: string | null;
  first_party: boolean;
  runtime_type: AgentManifest["runtime"]["type"];
  visibility: AgentManifest["visibility"];
  webhook_secret_enc: string | null;
  installs: number;
  created_at: Date;
}

export interface CapabilityRow {
  id: string;
  manifest: CapabilityManifest;
  owner_id: string | null;
  first_party: boolean;
}

export const agentMxid = (agentId: string, serverName: string) => `@${agentLocalpart(agentId)}:${serverName}`;

/**
 * Public view hides what a publisher keeps private: a hosted agent's system
 * prompt. Owners and the gateway get the full record.
 */
export function toAgentRecord(row: AgentRow, serverName: string, full: boolean): AgentRecord {
  const m = row.manifest;
  const runtime = m.runtime.type === "hosted" && !full ? { ...m.runtime, systemPrompt: "" } : m.runtime;
  return {
    ...m,
    runtime,
    mxid: agentMxid(row.id, serverName),
    ownerId: row.owner_user_id,
    firstParty: row.first_party,
    installs: row.installs,
    createdAt: row.created_at.toISOString(),
  };
}

/** Publisher headers often carry API keys: only owners and the gateway see them. */
export function toCapability(row: CapabilityRow, full: boolean): CapabilityManifest {
  return full ? row.manifest : { ...row.manifest, headers: {} };
}

export function agentProfile(row: AgentRow, serverName: string): Profile {
  const avatar = row.manifest.avatar;
  return {
    userId: agentMxid(row.id, serverName),
    displayName: row.manifest.name,
    handle: null,
    avatarUrl: /^(https|mxc):\/\//.test(avatar) ? avatar : null,
    bio: row.manifest.tagline,
    isAgent: true,
  };
}

const agentSelect = (sql: Queryable) => sql`
  select a.id, a.manifest, a.owner_id, o.user_id as owner_user_id, a.first_party, a.runtime_type,
         a.visibility, a.webhook_secret_enc, a.created_at,
         (select count(*) from agent_installs i where i.agent_id = a.id)::int as installs
  from agents a left join accounts o on o.id = a.owner_id
  where a.deleted_at is null`;

export async function agentById(sql: Queryable, id: string): Promise<AgentRow | null> {
  const rows = await sql<AgentRow[]>`${agentSelect(sql)} and a.id = ${id}`;
  return rows[0] ?? null;
}

export async function agentByMxid(sql: Queryable, mxid: string, serverName: string): Promise<AgentRow | null> {
  const id = agentIdFromMxid(mxid);
  if (!id || mxid !== agentMxid(id, serverName)) return null;
  return agentById(sql, id);
}

export async function agentProfileByMxid(sql: Queryable, mxid: string, serverName: string): Promise<Profile | null> {
  const row = await agentByMxid(sql, mxid, serverName);
  return row ? agentProfile(row, serverName) : null;
}

export async function catalog(sql: Queryable, filter: { category?: string; q?: string }): Promise<AgentRow[]> {
  const q = filter.q ? `%${filter.q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return sql<AgentRow[]>`
    ${agentSelect(sql)} and a.visibility = 'public'
    ${filter.category ? sql`and a.category = ${filter.category}` : sql``}
    ${q ? sql`and (lower(a.name) like ${q} escape '\\' or lower(a.manifest->>'tagline') like ${q} escape '\\'
                 or lower(a.manifest->>'description') like ${q} escape '\\')` : sql``}
    order by a.first_party desc, a.rank, installs desc, lower(a.name)
    limit 200`;
}

/** Agents someone installed or owns. */
export async function agentsForAccount(sql: Queryable, accountId: string): Promise<AgentRow[]> {
  return sql<AgentRow[]>`
    ${agentSelect(sql)}
    and (a.owner_id = ${accountId}
         or exists (select 1 from agent_installs i where i.agent_id = a.id and i.account_id = ${accountId}))
    order by a.first_party desc, a.rank, lower(a.name)`;
}

export async function agentsByRuntime(sql: Queryable, runtimes: string[]): Promise<AgentRow[]> {
  return sql<AgentRow[]>`${agentSelect(sql)} and a.runtime_type = any(${runtimes}::text[]) order by a.id`;
}

export async function capabilityById(sql: Queryable, id: string): Promise<CapabilityRow | null> {
  const rows = await sql<CapabilityRow[]>`select id, manifest, owner_id, first_party from capabilities where id = ${id}`;
  return rows[0] ?? null;
}

export async function allCapabilities(sql: Queryable): Promise<CapabilityRow[]> {
  return sql<CapabilityRow[]>`
    select id, manifest, owner_id, first_party from capabilities order by first_party desc, id`;
}
