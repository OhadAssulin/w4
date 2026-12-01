// Postgres connection pool (porsager/postgres v4).
import postgres, { type ISql, type Sql } from "postgres";

export type Db = Sql;
/** Anything that can run a query: the pool or a transaction. */
export type Queryable = ISql;

export function connect(url: string, options: { max?: number } = {}): Db {
  return postgres(url, {
    max: options.max ?? 10,
    idle_timeout: 30,
    connect_timeout: 10,
    // Keep Postgres NOTICE messages (e.g. "relation already exists, skipping") out of the logs.
    onnotice: () => {},
  });
}
