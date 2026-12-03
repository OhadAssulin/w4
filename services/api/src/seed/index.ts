// Idempotent seeding at startup: the capabilities W4 ships. W4 ships no agents
// of its own: every agent, including the ones W4 used to run, is published to
// the Agent Store by its developer and runs in its own process.
import { CapabilityManifest } from "@w4/events";
import type { Db } from "../db/connection.js";
import { FIRST_PARTY_CAPABILITIES } from "./capabilities.js";

export async function seedRegistry(sql: Db): Promise<{ agents: number; capabilities: number; retired: number }> {
  const capabilities = FIRST_PARTY_CAPABILITIES.map((c) => CapabilityManifest.parse(c));
  let retired = 0;
  await sql.begin(async (tx) => {
    for (const cap of capabilities) {
      const rows = await tx`
        insert into capabilities (id, manifest, first_party) values (${cap.id}, ${tx.json(cap as never)}, true)
        on conflict (id) do update set manifest = excluded.manifest, updated_at = now()
        where capabilities.first_party
        returning id`;
      if (!rows.length) throw new Error(`capability id "${cap.id}" is taken by a third party`);
    }
    // Agents W4 used to run itself are retired; their ids stay reserved.
    const gone = await tx`
      update agents set deleted_at = now(), updated_at = now() where first_party and deleted_at is null returning id`;
    if (gone.length) await tx`delete from agent_installs where agent_id = any(${gone.map((r) => r.id as string)}::text[])`;
    retired = gone.length;
  });
  return { agents: 0, capabilities: capabilities.length, retired };
}
