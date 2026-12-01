// Request authentication. Routes declare `config.auth`:
//   public   – no credentials needed (default)
//   optional – a valid Matrix token, if present, sets request.principal
//   user     – a person's Matrix access token
//   any      – a person's or an agent's Matrix access token (read-only endpoints)
//   internal – Bearer GATEWAY_SHARED_SECRET (agent gateway only)
import type { FastifyInstance, FastifyRequest } from "fastify";
import { agentIdFromMxid, isAgentMxid } from "@w4/events";
import type { Queryable } from "../db/connection.js";
import { LruCache } from "../lib/lru.js";
import { safeEqual, sha256Hex } from "../lib/crypto.js";
import type { MatrixApi } from "../matrix/client.js";
import { forbidden, unauthorized } from "./errors.js";

export type UserPrincipal = { kind: "user"; accountId: string; localpart: string; userId: string };
export type AgentPrincipal = { kind: "agent"; agentId: string; userId: string };
export type Principal = UserPrincipal | AgentPrincipal;

export type AuthMode = "public" | "optional" | "user" | "any" | "internal";

declare module "fastify" {
  interface FastifyContextConfig {
    auth?: AuthMode;
    /** Accept ?access_token= (EventSource can't set headers). */
    queryToken?: boolean;
  }
  interface FastifyRequest {
    principal: Principal | null;
    /** The verified Matrix access token of the caller, when there is one. */
    accessToken: string | null;
  }
}

const CACHE_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 10_000;

/** Maps Matrix access tokens to principals, caching /whoami for 60 s. */
export class SessionResolver {
  readonly #cache = new LruCache<Principal | null>(10_000, CACHE_TTL_MS);

  constructor(
    private readonly sql: Queryable,
    private readonly matrix: MatrixApi,
    private readonly serverName: string,
  ) {}

  async resolve(accessToken: string): Promise<Principal | null> {
    const key = sha256Hex(accessToken);
    const cached = this.#cache.get(key);
    if (cached !== undefined) return cached;
    const who = await this.matrix.whoami(accessToken);
    const principal = who ? await this.principalFor(who.userId) : null;
    this.#cache.set(key, principal, principal ? CACHE_TTL_MS : NEGATIVE_TTL_MS);
    return principal;
  }

  /** Drops a token from the cache (e.g. after the homeserver rejected it). */
  forget(accessToken: string): void {
    this.#cache.delete(sha256Hex(accessToken));
  }

  private async principalFor(userId: string): Promise<Principal | null> {
    if (!userId.endsWith(`:${this.serverName}`)) return null;
    if (isAgentMxid(userId)) {
      const agentId = agentIdFromMxid(userId);
      if (!agentId) return null;
      const rows = await this.sql<{ id: string }[]>`
        select id from agents where id = ${agentId} and deleted_at is null`;
      return rows.length ? { kind: "agent", agentId, userId } : null;
    }
    const rows = await this.sql<{ id: string; localpart: string }[]>`
      select id, localpart from accounts where user_id = ${userId}`;
    const row = rows[0];
    return row ? { kind: "user", accountId: row.id, localpart: row.localpart, userId } : null;
  }
}

export function bearerToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (header) {
    const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
    return match?.[1] ?? null;
  }
  if (req.routeOptions.config.queryToken) {
    const token = (req.query as Record<string, unknown> | undefined)?.access_token;
    return typeof token === "string" && token.length > 0 ? token : null;
  }
  return null;
}

/** The authenticated person, for routes declared with auth: "user". */
export function userOf(req: FastifyRequest): UserPrincipal {
  const p = req.principal;
  if (!p || p.kind !== "user") throw unauthorized();
  return p;
}

export function registerAuth(app: FastifyInstance, sessions: SessionResolver, gatewaySecret: string): void {
  app.decorateRequest("principal", null);
  app.decorateRequest("accessToken", null);

  app.addHook("preHandler", async (req) => {
    const mode = req.routeOptions.config.auth ?? "public";
    if (mode === "public") return;
    const token = bearerToken(req);

    if (mode === "internal") {
      if (!token || !safeEqual(token, gatewaySecret)) throw unauthorized("Internal endpoint.");
      return;
    }
    if (!token) {
      if (mode === "optional") return;
      throw unauthorized();
    }
    const principal = await sessions.resolve(token);
    if (!principal) {
      if (mode === "optional") return;
      throw unauthorized("Your session has expired. Please sign in again.");
    }
    if (mode === "user" && principal.kind !== "user") {
      throw forbidden("agents_not_allowed", "Agents can't call this endpoint.");
    }
    req.principal = principal;
    req.accessToken = token;
  });
}
