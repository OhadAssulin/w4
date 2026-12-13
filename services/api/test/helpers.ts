// Test harness: the real app and database, with fake Matrix, mail and SMS edges.
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { jwtVerify } from "jose";
import { expect } from "vitest";
import type { LoginResult } from "@w4/events";
import { buildApp } from "../src/app.js";
import { createConsoleSms, type LocalSms } from "../src/auth/sms.js";
import type { Mailer, OutgoingMail } from "../src/auth/mailer.js";
import type { OidcProvider, OidcProviderId } from "../src/auth/oidc-providers.js";
import { loadConfig, type Config } from "../src/config.js";
import { createContext, type AppContext } from "../src/context.js";
import { connect, type Db } from "../src/db/connection.js";
import { randomToken } from "../src/lib/crypto.js";
import type { MatrixApi } from "../src/matrix/client.js";
import { seedRegistry } from "../src/seed/index.js";
import { testDatabaseUrl } from "./db-url.js";

export const SECRETS = {
  JWT_SECRET: "test-jwt-secret-0123456789abcdefghijklmnop",
  API_SESSION_SECRET: "test-session-secret-0123456789abcdefghijkl",
  GATEWAY_SHARED_SECRET: "test-gateway-secret-0123456789abcdefghijk",
  CONTACT_PEPPER: "test-pepper-0123456789",
};

export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    RATE_LIMITS: "off",
    DATABASE_URL: testDatabaseUrl(),
    HOMESERVER_URL: "http://synapse.test",
    SERVER_NAME: "w4.test",
    API_URL: "http://api.test",
    SMTP_URL: "smtp://mail.test:25",
    SMS_DRIVER: "console",
    // Never this machine's own ~/.w4/brand: tests see the W4 brand unless they set one.
    W4_BRAND_DIR: "/nonexistent/w4-test-brand",
    ...SECRETS,
    ...overrides,
  });
}

/** Stands in for Synapse: "logs in" with our JWT exactly as Synapse checks it, and answers /whoami. */
export class FakeMatrix implements MatrixApi {
  readonly tokens = new Map<string, string>();
  readonly displayNames = new Map<string, string>();
  constructor(private readonly config: Config) {}

  async login(matrixLoginToken: string): Promise<{ accessToken: string; userId: string }> {
    const { payload } = await jwtVerify(matrixLoginToken, new TextEncoder().encode(this.config.jwtSecret), {
      issuer: "w4-api",
      audience: "w4-synapse",
      algorithms: ["HS256"],
    });
    const userId = `@${payload.sub}:${this.config.serverName}`;
    const accessToken = `syt_${randomToken(12)}`;
    this.tokens.set(accessToken, userId);
    return { accessToken, userId };
  }

  async whoami(accessToken: string) {
    const userId = this.tokens.get(accessToken);
    return userId ? { userId, deviceId: "TESTDEVICE" } : null;
  }

  /** Rooms each user is joined to (tests add to this). */
  readonly joined = new Map<string, Set<string>>();

  async isJoined(accessToken: string, roomId: string) {
    const userId = this.tokens.get(accessToken);
    return Boolean(userId && this.joined.get(userId)?.has(roomId));
  }

  async setDisplayName(_token: string, userId: string, displayName: string) {
    this.displayNames.set(userId, displayName);
  }
}

export class Mailbox implements Mailer {
  readonly sent: OutgoingMail[] = [];
  async send(mail: OutgoingMail) {
    this.sent.push(mail);
  }
  last(to: string): OutgoingMail {
    const address = to.trim().toLowerCase();
    const mail = [...this.sent].reverse().find((m) => m.to === address);
    if (!mail) throw new Error(`no mail to ${to}`);
    return mail;
  }
  code(to: string): string {
    const code = /\b(\d{6})\b/.exec(this.last(to).text)?.[1];
    if (!code) throw new Error("no code in mail");
    return code;
  }
  magicCode(to: string): string {
    const code = /w4:\/\/auth\?code=([A-Za-z0-9_-]+)/.exec(this.last(to).text)?.[1];
    if (!code) throw new Error("no magic link in mail");
    return code;
  }
}

export interface Harness {
  app: FastifyInstance;
  ctx: AppContext;
  sql: Db;
  matrix: FakeMatrix;
  mailbox: Mailbox;
  sms: LocalSms;
  close(): Promise<void>;
}

export async function createHarness(
  opts: { config?: Record<string, string>; oidc?: Map<OidcProviderId, OidcProvider> } = {},
): Promise<Harness> {
  const config = testConfig(opts.config);
  const sql = connect(config.databaseUrl, { max: 5 });
  const matrix = new FakeMatrix(config);
  const mailbox = new Mailbox();
  const sms = createConsoleSms(() => {});
  const ctx = createContext(config, sql, { matrix, mailer: mailbox, sms, oidc: opts.oidc ?? new Map() });
  const app = await buildApp(ctx);
  await app.ready();
  return {
    app,
    ctx,
    sql,
    matrix,
    mailbox,
    sms,
    close: async () => {
      await app.close();
      await sql.end({ timeout: 5 });
    },
  };
}

/** Empties every table (except migrations) and re-seeds the registry. */
export async function resetDatabase(sql: Db): Promise<void> {
  const tables = await sql<{ tablename: string }[]>`
    select tablename from pg_tables where schemaname = current_schema() and tablename <> 'schema_migrations'`;
  if (tables.length) {
    await sql.unsafe(`truncate table ${tables.map((t) => `"${t.tablename}"`).join(", ")} restart identity cascade`);
  }
  await seedRegistry(sql);
}

export type Json = Record<string, unknown> & { error?: { code: string; message: string } };

export async function call(
  app: FastifyInstance,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: Json & Json[]; res: LightMyRequestResponse }> {
  const res = await app.inject({
    method,
    url,
    headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  const body = res.body ? (JSON.parse(res.body) as Json & Json[]) : ({} as Json & Json[]);
  return { status: res.statusCode, body, res };
}

export interface TestUser {
  token: string;
  userId: string;
  login: LoginResult;
}

/** Signs a person up through the real email-code flow and logs them into the fake homeserver. */
export async function signUp(h: Harness, email: string, profile?: { displayName?: string; handle?: string }): Promise<TestUser> {
  const start = await call(h.app, "POST", "/auth/email/start", { body: { email } });
  expect(start.status).toBe(200);
  const verify = await call(h.app, "POST", "/auth/code/verify", { body: { target: email, code: h.mailbox.code(email) } });
  expect(verify.status).toBe(200);
  const login = verify.body as unknown as LoginResult;
  const { accessToken } = await h.matrix.login(login.matrixLoginToken);
  if (profile) expect((await call(h.app, "PATCH", "/me", { token: accessToken, body: profile })).status).toBe(200);
  return { token: accessToken, userId: login.userId, login };
}
