// GET /auth/oidc/:provider/start and the provider callback (GET, or POST for Apple's form_post).
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context.js";
import { badRequest, notFound } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import { createExchangeCode } from "./exchange.js";
import { beginOidc, completeOidc, OidcError, type CallbackParams } from "./oidc.js";
import type { OidcProvider } from "./oidc-providers.js";

export const OIDC_EXCHANGE_TTL_SECONDS = 300;

const Callback = z.object({
  code: z.string().max(4096).optional(),
  state: z.string().max(512).optional(),
  error: z.string().max(256).optional(),
  user: z.string().max(4096).optional(),
});

const withParams = (base: string, params: Record<string, string>) => {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
};

export function registerOidcRoutes(app: FastifyInstance, ctx: AppContext): void {
  const redirects = ctx.config.authRedirects;
  const defaultRedirect = redirects[0] ?? "w4://auth";

  const providerFor = (req: FastifyRequest): OidcProvider => {
    const id = (req.params as { provider?: string }).provider;
    const provider = id === "google" || id === "apple" ? ctx.oidc.get(id) : undefined;
    if (!provider) throw notFound("That sign-in provider is not enabled.");
    return provider;
  };

  app.get("/auth/oidc/:provider/start", { config: limit(30, "15 minutes") }, async (req, reply) => {
    const provider = providerFor(req);
    const { redirect = defaultRedirect } = parse(z.object({ redirect: z.string().max(200).optional() }), req.query);
    if (!redirects.includes(redirect)) throw badRequest("invalid_redirect", "That redirect is not allowed.");
    const url = await beginOidc(ctx.sql, provider, ctx.config.apiUrl, redirect);
    return reply.header("cache-control", "no-store").redirect(url, 302);
  });

  const callback = async (req: FastifyRequest, reply: FastifyReply) => {
    const provider = providerFor(req);
    const params: CallbackParams = parse(Callback, req.method === "POST" ? req.body : req.query);
    reply.header("cache-control", "no-store").header("referrer-policy", "no-referrer");
    try {
      const { redirect, identity } = await completeOidc(ctx.sql, provider, ctx.config.apiUrl, params);
      const code = await createExchangeCode(ctx.sql, { kind: "oidc", identity, ttlSeconds: OIDC_EXCHANGE_TTL_SECONDS });
      return reply.redirect(withParams(redirect, { code }), 302);
    } catch (err) {
      if (!(err instanceof OidcError)) throw err;
      req.log.warn({ provider: provider.id, reason: err.reason }, "oidc sign-in failed");
      return reply.redirect(withParams(err.redirect ?? defaultRedirect, { error: err.reason }), 302);
    }
  };

  const config = limit(30, "15 minutes");
  app.get("/auth/oidc/:provider/callback", { config }, callback);
  app.post("/auth/oidc/:provider/callback", { config }, callback);
}
