// Finishes any successful sign-in: account upsert + Synapse login token.
import type { LoginResult } from "@w4/events";
import type { FastifyRequest } from "fastify";
import type { AppContext } from "../context.js";
import { signInIdentity, type VerifiedIdentity } from "./accounts.js";

/**
 * The homeserver URL this client can reach. Behind the Web4 proxy (which serves /_matrix
 * on the same origin) that is the origin the request arrived on; otherwise the configured one.
 */
export function homeserverFor(ctx: AppContext, req: FastifyRequest): string {
  if (ctx.config.homeserverSameOrigin && req.headers["x-forwarded-host"]) return `${req.protocol}://${req.host}`;
  return ctx.config.homeserverPublicUrl;
}

export async function completeSignIn(ctx: AppContext, identity: VerifiedIdentity, req: FastifyRequest): Promise<LoginResult> {
  const { account } = await signInIdentity(ctx.sql, identity, {
    serverName: ctx.config.serverName,
    pepper: ctx.config.contactPepper,
  });
  return {
    matrixLoginToken: await ctx.tokens.issue(account.localpart),
    homeserverUrl: homeserverFor(ctx, req),
    userId: account.user_id,
    // Show onboarding until it has been completed, not only on the very first sign-in.
    isNew: !account.onboarded,
  };
}
