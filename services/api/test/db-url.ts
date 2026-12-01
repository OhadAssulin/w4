// The integration-test database: TEST_DATABASE_URL, or DATABASE_URL (from /.env) with the db renamed to w4_test.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (!process.env.DATABASE_URL && existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("Set TEST_DATABASE_URL or DATABASE_URL (or create /.env) to run the API tests");
  const url = new URL(base);
  url.pathname = "/w4_test";
  return url.toString();
}
