// Getting a Matrix session for an agent.
//
//  agentToken      → POST {apiUrl}/agent-auth/login → short-lived JWT
//  getLoginToken() → any source of { matrixLoginToken, homeserverUrl } (the gateway)
//  JWT             → POST /_matrix/client/v3/login (org.matrix.login.jwt)
//
// The access token and device id are persisted so the agent keeps one
// device, and therefore one set of encryption keys, across restarts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AgentLoginResult } from "@w4/events";
import type { Logger } from "../log.js";
import { isTransientError, withRetry } from "../util/async.js";

export interface LoginToken {
  matrixLoginToken: string;
  homeserverUrl: string;
  mxid?: string;
}

export type LoginTokenSource = () => Promise<LoginToken>;

export interface Session {
  userId: string;
  accessToken: string;
  deviceId: string;
  homeserverUrl: string;
  createdAt: number;
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

async function postJson(url: string, body: unknown, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    // non-JSON error body
  }
  if (!res.ok) {
    const err = json as { error?: string; errcode?: string } | undefined;
    const e = new AuthError(`${url} → ${res.status} ${err?.errcode ?? ""} ${err?.error ?? text.slice(0, 200)}`.trim(), res.status);
    Object.assign(e, { statusCode: res.status });
    throw e;
  }
  return json;
}

/** Login token source backed by the public agent-auth endpoint (SDK agents). */
export function agentTokenSource(apiUrl: string, agentToken: string): LoginTokenSource {
  return async () => {
    const json = await postJson(`${apiUrl.replace(/\/$/, "")}/agent-auth/login`, { agentToken });
    return AgentLoginResult.parse(json);
  };
}

interface MatrixLoginResponse {
  user_id: string;
  access_token: string;
  device_id: string;
}

async function matrixJwtLogin(token: LoginToken, deviceId: string | undefined, deviceName: string): Promise<Session> {
  const hs = token.homeserverUrl.replace(/\/$/, "");
  const res = (await postJson(`${hs}/_matrix/client/v3/login`, {
    type: "org.matrix.login.jwt",
    token: token.matrixLoginToken,
    ...(deviceId ? { device_id: deviceId } : {}),
    initial_device_display_name: deviceName,
  })) as MatrixLoginResponse;
  return { userId: res.user_id, accessToken: res.access_token, deviceId: res.device_id, homeserverUrl: hs, createdAt: Date.now() };
}

async function whoami(session: Session): Promise<{ user_id: string; device_id?: string } | null> {
  const res = await fetch(`${session.homeserverUrl}/_matrix/client/v3/account/whoami`, {
    headers: { authorization: `Bearer ${session.accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw Object.assign(new Error(`whoami failed: ${res.status}`), { statusCode: res.status });
  return (await res.json()) as { user_id: string; device_id?: string };
}

export class SessionManager {
  private readonly file: string;

  constructor(
    storageDir: string,
    private readonly source: LoginTokenSource,
    private readonly log: Logger,
    private readonly deviceName = "Web4 agent",
  ) {
    mkdirSync(storageDir, { recursive: true });
    this.file = join(storageDir, "session.json");
  }

  stored(): Session | null {
    if (!existsSync(this.file)) return null;
    try {
      return JSON.parse(readFileSync(this.file, "utf8")) as Session;
    } catch {
      return null;
    }
  }

  private save(session: Session): void {
    writeFileSync(this.file, JSON.stringify(session, null, 2), { mode: 0o600 });
  }

  /** Reuse the stored session if it's still valid, otherwise log in on the same device. */
  async ensure(): Promise<Session> {
    const stored = this.stored();
    if (stored) {
      const me = await withRetry(() => whoami(stored), { retryable: isTransientError, attempts: 5 });
      if (me && me.user_id === stored.userId) return stored;
      this.log.info("stored session is no longer valid, logging in again", { device: stored.deviceId });
    }
    return this.login(stored?.deviceId);
  }

  /** Fresh login. Pass the previous device id to keep the same encryption device. */
  async login(deviceId?: string): Promise<Session> {
    const session = await withRetry(
      async () => matrixJwtLogin(await this.source(), deviceId, this.deviceName),
      {
        retryable: isTransientError,
        attempts: 6,
        onRetry: (err, attempt, delay) =>
          this.log.warn("login failed, retrying", { attempt, delayMs: Math.round(delay), error: String((err as Error).message) }),
      },
    );
    const prev = this.stored();
    if (prev && prev.userId !== session.userId) this.log.warn("agent identity changed", { from: prev.userId, to: session.userId });
    this.save(session);
    this.log.info("logged in", { userId: session.userId, device: session.deviceId });
    return session;
  }

  async isValid(session: Session): Promise<boolean> {
    return (await whoami(session)) !== null;
  }
}
