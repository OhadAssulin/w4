// Builds the Fastify application from a context (used by index.ts and the tests).
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import type { AppContext } from "./context.js";
import { registerAuth } from "./http/auth.js";
import { registerErrorHandling } from "./http/errors.js";
import { loggerOptions } from "./http/logging.js";
import { registerRateLimits } from "./http/rate-limit.js";
import { registerAuthRoutes } from "./auth/routes.js";
import { registerOidcRoutes } from "./auth/oidc-routes.js";
import { registerProfileRoutes } from "./profiles/routes.js";
import { registerContactRoutes } from "./social/contacts.js";
import { registerFriendRoutes } from "./social/friends.js";
import { registerBlockRoutes } from "./social/blocks.js";
import { registerInviteRoutes } from "./social/invites.js";
import { registerEventStream } from "./social/events.js";
import { registerAddedByRoutes } from "./social/added-by.js";
import { registerRegistryRoutes } from "./registry/routes.js";
import { registerDeveloperRoutes } from "./registry/developer.js";
import { registerInternalRoutes } from "./registry/internal.js";
import { registerInstallRoutes } from "./registry/installs.js";
import { registerAgentApiRoutes } from "./registry/agent-api.js";
import { registerAbilityChoiceRoutes } from "./registry/ability-choices.js";
import { registerCallRoutes } from "./calls/routes.js";
import { registerPushRoutes } from "./push/routes.js";
import { registerBrandingRoutes } from "./branding/routes.js";

export async function buildApp(ctx: AppContext): Promise<FastifyInstance> {
  const { config } = ctx;
  const app = Fastify({
    logger: loggerOptions(config.logLevel),
    trustProxy: config.trustProxy,
    bodyLimit: 256 * 1024,
    // SSE streams would otherwise keep close() waiting.
    forceCloseConnections: true,
  });

  registerErrorHandling(app);

  // Many clients send "content-type: application/json" on body-less POST/DELETE: treat that as no body.
  // Everything else goes through Fastify's parser (which rejects __proto__ / constructor poisoning).
  const json = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    if (typeof body === "string" && body.trim() === "") return done(null, undefined);
    json(req, body as string, done);
  });

  // Apple's OIDC callback is an HTML form POST.
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string", bodyLimit: 16 * 1024 },
    (_req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );

  await app.register(cors, {
    // The desktop renderer is served from the Vite dev server or file:// (Origin "file://" or "null").
    // Auth is a bearer token, never a cookie, so allowing these origins exposes no ambient credentials.
    origin: (origin, cb) => {
      const allowed = !origin || origin === "null" || origin.startsWith("file://") || config.corsOrigins.includes(origin);
      cb(null, allowed);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["authorization", "content-type"],
    maxAge: 600,
  });
  await registerRateLimits(app, config.rateLimits);
  registerAuth(app, ctx.sessions, config.gatewaySecret);

  app.addHook("onSend", async (_req, reply, payload) => {
    reply.header("x-content-type-options", "nosniff");
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    return payload;
  });

  app.get("/health", { config: { rateLimit: false } }, async (_req, reply) => {
    try {
      await ctx.sql`select 1`;
      return { ok: true };
    } catch {
      return reply.status(503).send({ error: { code: "unavailable", message: "Database unavailable." } });
    }
  });

  registerAuthRoutes(app, ctx);
  registerOidcRoutes(app, ctx);
  registerProfileRoutes(app, ctx);
  registerContactRoutes(app, ctx);
  registerFriendRoutes(app, ctx);
  registerBlockRoutes(app, ctx);
  registerInviteRoutes(app, ctx);
  registerEventStream(app, ctx);
  registerAddedByRoutes(app, ctx);
  registerRegistryRoutes(app, ctx);
  registerDeveloperRoutes(app, ctx);
  registerInternalRoutes(app, ctx);
  registerInstallRoutes(app, ctx);
  registerAgentApiRoutes(app, ctx);
  registerAbilityChoiceRoutes(app, ctx);
  registerCallRoutes(app, ctx);
  registerPushRoutes(app, ctx);
  registerBrandingRoutes(app, ctx);

  return app;
}
