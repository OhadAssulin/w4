// Rate limiting: a generous global limit plus tighter per-route limits.
// Requests are keyed by access token (hashed) when present, else by IP.
import type { FastifyInstance, FastifyRequest } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { sha256Hex } from "../lib/crypto.js";
import { bearerToken } from "./auth.js";
import { ApiError } from "./errors.js";

export function clientKey(req: FastifyRequest): string {
  const token = bearerToken(req);
  return token ? `t:${sha256Hex(token).slice(0, 32)}` : `ip:${req.ip}`;
}

/** Route config for a per-route limit, e.g. `config: { ...limit(10, "15 minutes") }`. */
export const limit = (max: number, timeWindow: string) => ({ rateLimit: { max, timeWindow } });

export async function registerRateLimits(app: FastifyInstance, enabled: boolean): Promise<void> {
  if (!enabled) return;
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: "1 minute",
    keyGenerator: clientKey,
    errorResponseBuilder: (_req, context) =>
      new ApiError(429, "rate_limited", `Too many requests. Try again in ${context.after}.`, {
        "retry-after": String(Math.ceil(context.ttl / 1000)),
      }),
  });
}
