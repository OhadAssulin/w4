// A browser's databases are read from a private copy: the browser may be
// running (and holding them), and W4 never writes to another browser's files.
// The copy (with its -wal / -journal / -shm) goes into a fresh 0700 temp
// folder that's removed afterwards, whatever happens. The copy is opened
// read-write only so SQLite can replay a copied write-ahead log into it.
import { chmodSync, copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Runs `fn` on a copy of the database at `path`; null (without calling `fn`) if there's no such file. */
export function withSnapshot<T>(path: string, fn: (db: DatabaseSync) => T): T | null {
  if (!existsSync(path)) return null;
  const dir = mkdtempSync(join(tmpdir(), "w4-import-"));
  try {
    chmodSync(dir, 0o700);
    const copy = join(dir, basename(path));
    copyFileSync(path, copy);
    for (const ext of ["-wal", "-journal", "-shm"]) if (existsSync(path + ext)) copyFileSync(path + ext, copy + ext);
    const db = new DatabaseSync(copy);
    try {
      return fn(db);
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export type Row = Record<string, unknown>;

/** All rows, integers as BigInt: Chrome's times (µs since 1601) are too big for a JS number. */
export function allRows(db: DatabaseSync, sql: string, ...params: (string | number | bigint)[]): Row[] {
  const stmt = db.prepare(sql);
  stmt.setReadBigInts(true);
  return stmt.all(...params) as Row[];
}

export const int = (v: unknown): number => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : 0);
export const big = (v: unknown): bigint => (typeof v === "bigint" ? v : typeof v === "number" ? BigInt(Math.trunc(v)) : 0n);
export const text = (v: unknown): string => (typeof v === "string" ? v : "");
export const bytes = (v: unknown): Uint8Array => (v instanceof Uint8Array ? v : new Uint8Array(0));

/** The database's schema version (its meta table), or 0. */
export function metaVersion(db: DatabaseSync): number {
  try {
    const row = allRows(db, "SELECT value FROM meta WHERE key = 'version'")[0];
    return Number.parseInt(text(row?.value) || String(int(row?.value)), 10) || 0;
  } catch {
    return 0;
  }
}
