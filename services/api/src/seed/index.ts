// Idempotent seeding of first-party agents and capabilities at startup.
import { AgentManifest, CapabilityManifest } from "@w4/events";
import type { Db } from "../db/connection.js";
import { FIRST_PARTY_AGENTS } from "./agents/index.js";
import { FIRST_PARTY_CAPABILITIES } from "./capabilities.js";

export async function seedRegistry(sql: Db): Promise<{ agents: number; capabilities: number }> {
  const capabilities = FIRST_PARTY_CAPABILITIES.map((c) => CapabilityManifest.parse(c));
  const agents = FIRST_PARTY_AGENTS.map((a) => AgentManifest.parse(a));
  await sql.begin(async (tx) => {
    // Capabilities first: hosted agents reference them.
    for (const cap of capabilities) {
      const rows = await tx`
        insert into capabilities (id, manifest, first_party) values (${cap.id}, ${tx.json(cap as never)}, true)
        on conflict (id) do update set manifest = excluded.manifest, updated_at = now()
        where capabilities.first_party
        returning id`;
      if (!rows.length) throw new Error(`capability id "${cap.id}" is taken by a third party`);
    }
    for (const [rank, agent] of agents.entries()) {
      const rows = await tx`
        insert into agents (id, manifest, name, category, visibility, runtime_type, first_party, rank)
        values (${agent.id}, ${tx.json(agent as never)}, ${agent.name}, ${agent.category}, ${agent.visibility},
                ${agent.runtime.type}, true, ${rank})
        on conflict (id) do update set manifest = excluded.manifest, name = excluded.name,
          category = excluded.category, visibility = excluded.visibility, runtime_type = excluded.runtime_type,
          rank = excluded.rank, deleted_at = null, updated_at = now()
        where agents.first_party
        returning id`;
      if (!rows.length) throw new Error(`agent id "${agent.id}" is taken by a third party`);
    }
  });
  return { agents: agents.length, capabilities: capabilities.length };
}
