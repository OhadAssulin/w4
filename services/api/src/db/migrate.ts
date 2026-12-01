// Minimal SQL migration runner: applies migrations/*.sql in name order, once each,
// inside one transaction guarded by an advisory lock (safe with many instances).
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import type { Db } from "./connection.js";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));
const LOCK_KEY = 4_771_000_001; // arbitrary, stable

export async function listMigrations(dir = MIGRATIONS_DIR): Promise<string[]> {
  const files = await readdir(dir);
  return files.filter((f) => /^\d{3,}_[a-z0-9_]+\.sql$/.test(f)).sort();
}

/** Applies pending migrations; returns the versions applied in this run. */
export async function migrate(sql: Db, dir = MIGRATIONS_DIR): Promise<string[]> {
  const files = await listMigrations(dir);
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${LOCK_KEY}::int8)`;
    await tx`
      create table if not exists schema_migrations (
        version text primary key,
        applied_at timestamptz not null default now()
      )`;
    const rows = await tx<{ version: string }[]>`select version from schema_migrations`;
    const applied = new Set(rows.map((r) => r.version));
    const done: string[] = [];
    for (const file of files) {
      const version = file.replace(/\.sql$/, "");
      if (applied.has(version)) continue;
      const text = await readFile(join(dir, file), "utf8");
      await tx.unsafe(text);
      await tx`insert into schema_migrations (version) values (${version})`;
      done.push(version);
    }
    return done;
  });
}
