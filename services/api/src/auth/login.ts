// Finishes any successful sign-in: account upsert + Synapse login token.
import type { LoginResult } from "@w4/events";
import type { AppContext } from "../context.js";
import { signInIdentity, type VerifiedIdentity } from "./accounts.js";

export async function completeSignIn(ctx: AppContext, identity: VerifiedIdentity): Promise<LoginResult> {
  const { account } = await signInIdentity(ctx.sql, identity, {
    serverName: ctx.config.serverName,
    pepper: ctx.config.contactPepper,
  });
  return {
    matrixLoginToken: await ctx.tokens.issue(account.localpart),
    homeserverUrl: ctx.config.homeserverPublicUrl,
    userId: account.user_id,
    // Show onboarding until it has been completed, not only on the very first sign-in.
    isNew: !account.onboarded,
  };
}
