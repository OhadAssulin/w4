// DEV ONLY (W4_GATEWAY_DEV_FALLBACK=1): when the API isn't running, load
// first-party manifests from fixtures and mint Matrix login JWTs locally
// with JWT_SECRET, exactly like the API would. Never enable in production.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { CapabilityManifest, InternalAgent, agentLocalpart, type AgentLoginResult } from "@w4/events";
import type { RegistrySource } from "./types.js";

const b64url = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** HS256 JWT for Synapse's org.matrix.login.jwt (iss=w4-api, aud=w4-synapse). */
export function mintDevJwt(secret: string, sub: string, ttlSeconds = 120): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url({ alg: "HS256", typ: "JWT" });
  const body = b64url({ sub, iss: "w4-api", aud: "w4-synapse", iat: now, exp: now + ttlSeconds });
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

const Fixture = z.object({
  agents: z.array(z.unknown()),
  capabilities: z.array(z.unknown()).default([]),
});

export class DevFixtureRegistry implements RegistrySource {
  readonly kind = "dev-fixtures" as const;

  constructor(
    private readonly fixturePath: string,
    private readonly jwtSecret: string,
    private readonly homeserverUrl: string,
    private readonly serverName: string,
  ) {
    if (!jwtSecret) throw new Error("W4_GATEWAY_DEV_FALLBACK needs JWT_SECRET");
  }

  private load() {
    return Fixture.parse(JSON.parse(readFileSync(this.fixturePath, "utf8")));
  }

  async agents(): Promise<InternalAgent[]> {
    return this.load().agents.map((a) => {
      const base = a as Record<string, unknown>;
      return InternalAgent.parse({
        mxid: `@${agentLocalpart(String(base.id))}:${this.serverName}`,
        ownerId: null,
        firstParty: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        ...base,
      });
    });
  }

  async capabilities(): Promise<CapabilityManifest[]> {
    return this.load().capabilities.map((c) => CapabilityManifest.parse(c));
  }

  async login(agentId: string): Promise<AgentLoginResult> {
    const localpart = agentLocalpart(agentId);
    return {
      matrixLoginToken: mintDevJwt(this.jwtSecret, localpart),
      homeserverUrl: this.homeserverUrl,
      mxid: `@${localpart}:${this.serverName}`,
    };
  }
}

/**
 * The API when it's reachable; the dev fixtures only when the flag is set
 * and the API is down. Each call decides afresh, so the gateway switches to
 * the API as soon as it comes up.
 */
export class FallbackRegistry implements RegistrySource {
  private lastKind: "api" | "dev-fixtures" = "api";

  constructor(
    private readonly primary: RegistrySource,
    private readonly dev: RegistrySource,
    private readonly onSwitch: (kind: "api" | "dev-fixtures", err?: unknown) => void,
  ) {}

  get kind(): "api" | "dev-fixtures" {
    return this.lastKind;
  }

  private async pick<T>(fn: (s: RegistrySource) => Promise<T>): Promise<T> {
    try {
      const out = await fn(this.primary);
      if (this.lastKind !== "api") this.onSwitch("api");
      this.lastKind = "api";
      return out;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status && status !== 404 && status < 500) throw err; // auth/config errors must surface
      if (this.lastKind !== "dev-fixtures") this.onSwitch("dev-fixtures", err);
      this.lastKind = "dev-fixtures";
      return fn(this.dev);
    }
  }

  agents() {
    return this.pick((s) => s.agents());
  }
  capabilities() {
    return this.pick((s) => s.capabilities());
  }
  login(agentId: string) {
    return this.pick((s) => s.login(agentId));
  }
}
