// agent_installs rows and their two views: the person's (no secrets) and the
// agent's (everything the person filled in).
import {
  AbilityChoices,
  AgentPermissions,
  AgentPersona,
  InstallPlan,
  type AgentInstallation,
  type ConfigValue,
  type InstallStatus,
  type MyInstall,
} from "@w4/events";
import type { Queryable } from "../db/connection.js";
import type { SecretBox } from "../lib/crypto.js";

export interface InstallRow {
  account_id: string;
  agent_id: string;
  user_id: string;
  display_name: string | null;
  status: InstallStatus;
  plan: unknown;
  settings: Record<string, ConfigValue>;
  /** key → sealed value */
  secrets: Record<string, string>;
  permissions: unknown;
  persona: unknown;
  abilities: unknown;
  created_at: Date;
  updated_at: Date;
}

const secretContext = (accountId: string, agentId: string, key: string) => `install:${accountId}:${agentId}:${key}`;

export const sealSetting = (box: SecretBox, accountId: string, agentId: string, key: string, value: string) =>
  box.seal(value, secretContext(accountId, agentId, key));

const openSetting = (box: SecretBox, row: InstallRow, key: string, sealed: string): string | null => {
  try {
    return box.open(sealed, secretContext(row.account_id, row.agent_id, key));
  } catch {
    return null; // e.g. API_SESSION_SECRET changed: the person must enter it again.
  }
};

const permissionsOf = (row: InstallRow) => AgentPermissions.parse(row.permissions ?? {});
const personaOf = (row: InstallRow) => {
  const parsed = AgentPersona.safeParse(row.persona ?? {});
  return parsed.success ? parsed.data : {};
};
/** The person's ability choices (ones that don't parse are dropped). */
export const abilitiesOf = (row: Pick<InstallRow, "abilities">): AbilityChoices => {
  const parsed = AbilityChoices.safeParse(row.abilities ?? {});
  return parsed.success ? parsed.data : {};
};
const planOf = (row: InstallRow) => {
  const parsed = InstallPlan.safeParse(row.plan);
  return parsed.success ? parsed.data : null;
};

export function toMyInstall(row: InstallRow): MyInstall {
  return {
    agentId: row.agent_id,
    status: row.status,
    plan: planOf(row),
    settings: row.settings ?? {},
    secretsSet: Object.keys(row.secrets ?? {}).sort(),
    permissions: permissionsOf(row),
    persona: personaOf(row),
    abilities: abilitiesOf(row),
    installedAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toAgentInstallation(row: InstallRow, box: SecretBox): AgentInstallation {
  const settings: Record<string, ConfigValue> = { ...(row.settings ?? {}) };
  for (const [key, sealed] of Object.entries(row.secrets ?? {})) {
    const value = openSetting(box, row, key, sealed);
    if (value !== null) settings[key] = value;
  }
  return {
    userId: row.user_id,
    displayName: row.display_name || row.user_id,
    persona: personaOf(row),
    status: row.status,
    plan: planOf(row),
    settings,
    permissions: permissionsOf(row),
    abilities: abilitiesOf(row),
    installedAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const installSelect = (sql: Queryable) => sql`
  select i.account_id, i.agent_id, a.user_id, a.display_name, i.status, i.plan, i.settings, i.secrets,
         i.permissions, i.persona, i.abilities, i.created_at, i.updated_at
  from agent_installs i join accounts a on a.id = i.account_id`;

export async function installOf(sql: Queryable, accountId: string, agentId: string): Promise<InstallRow | null> {
  const rows = await sql<InstallRow[]>`${installSelect(sql)} where i.account_id = ${accountId} and i.agent_id = ${agentId}`;
  return rows[0] ?? null;
}

export async function installsOfAccount(sql: Queryable, accountId: string): Promise<InstallRow[]> {
  return sql<InstallRow[]>`
    ${installSelect(sql)} join agents g on g.id = i.agent_id and g.deleted_at is null
    where i.account_id = ${accountId} order by i.created_at`;
}

export async function installsOfAgent(sql: Queryable, agentId: string, limit = 500): Promise<InstallRow[]> {
  return sql<InstallRow[]>`${installSelect(sql)} where i.agent_id = ${agentId} order by i.created_at limit ${limit}`;
}

export async function installOfUser(sql: Queryable, agentId: string, userId: string): Promise<InstallRow | null> {
  const rows = await sql<InstallRow[]>`${installSelect(sql)} where i.agent_id = ${agentId} and a.user_id = ${userId}`;
  return rows[0] ?? null;
}
