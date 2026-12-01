// Creates the w4_test database if needed and brings its schema up to date.
import postgres from "postgres";
import { migrate } from "../src/db/migrate.js";
import { testDatabaseUrl } from "./db-url.js";

export default async function setup(): Promise<void> {
  const url = new URL(testDatabaseUrl());
  const dbName = url.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const adminSql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  try {
    const exists = await adminSql`select 1 from pg_database where datname = ${dbName}`;
    if (!exists.length) await adminSql.unsafe(`create database "${dbName.replace(/"/g, "")}"`);
  } finally {
    await adminSql.end();
  }
  const sql = postgres(url.toString(), { max: 1, onnotice: () => {} });
  try {
    await migrate(sql);
  } finally {
    await sql.end();
  }
}
