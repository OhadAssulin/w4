// Public sign-in endpoints: providers, email/phone codes, magic links, exchange.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AuthProviders, CodeVerify, EmailDirect, EmailStart, ExchangeCode, PhoneStart, type LoginResult } from "@w4/events";
import type { AppContext } from "../context.js";
import { ApiError, badRequest, forbidden, notFound } from "../http/errors.js";
import { limit } from "../http/rate-limit.js";
import { parse } from "../http/validate.js";
import type { VerifiedIdentity } from "./accounts.js";
import {
  CODE_TTL_MINUTES,
  codeMatches,
  consumeCode,
  deleteCode,
  generateCode,
  invalidCode,
  issueCode,
  MAX_ATTEMPTS,
  takeAttempt,
  type CodeChannel,
} from "./codes.js";
import { normaliseEmail } from "./email.js";
import { renderMagicLinkPage, renderSignInEmail, type EmailBrand } from "./email-template.js";
import { createExchangeCode, redeemExchangeCode } from "./exchange.js";
import { completeSignIn } from "./login.js";
import { normalisePhone } from "./phone.js";

const deliveryFailed = () => new ApiError(502, "delivery_failed", "We couldn't send the code. Please try again.");
const EXCHANGE_CODE = /^[A-Za-z0-9_-]{16,128}$/;

const identityFor = (channel: CodeChannel, target: string): VerifiedIdentity =>
  channel === "email"
    ? { provider: "email", subject: target, email: target, emailVerified: true, phone: null, name: null }
    : { provider: "phone", subject: target, email: null, emailVerified: false, phone: target, name: null };

/** The brand as email shows it: the icon by URL (mail clients drop data: images). */
async function emailBrand(ctx: AppContext): Promise<EmailBrand> {
  const { info, assets } = await ctx.brand.get();
  return { name: info.name, accent: info.accent, iconUrl: assets.icon ? `${ctx.config.apiUrl}/branding/icon` : null };
}

/** "Acme" <hello@w4.local>, unless MAIL_FROM says otherwise. */
const mailFrom = (ctx: AppContext, name: string) => ctx.config.smtp?.from ?? `${name.replace(/[<>",;]/g, "")} <hello@w4.local>`;

export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): void {
  const deepLinkBase = ctx.config.authRedirects[0] ?? "w4://auth";
  const apiOrigin = new URL(ctx.config.apiUrl).origin;

  app.get("/auth/providers", async (): Promise<AuthProviders> => ({
    oidc: [...ctx.oidc.keys()],
    email: ctx.mailer !== null || ctx.config.emailDirect,
    emailDirect: ctx.config.emailDirect,
    phone: ctx.sms !== null,
  }));

  // Pre-1.0: sign in with just an email address, no code. Off unless EMAIL_SIGNIN=direct.
  app.post("/auth/email/direct", { config: limit(20, "15 minutes") }, async (req): Promise<LoginResult> => {
    if (!ctx.config.emailDirect) throw notFound("Email sign-in without a code is not enabled on this server.");
    const email = normaliseEmail(parse(EmailDirect, req.body).email);
    if (!email) throw badRequest("invalid_email", "That doesn't look like an email address.");
    return completeSignIn(ctx, identityFor("email", email), req);
  });

  app.post("/auth/email/start", { config: limit(20, "15 minutes") }, async (req) => {
    const mailer = ctx.mailer;
    if (!mailer) throw notFound("Email sign-in is not enabled on this server.");
    const email = normaliseEmail(parse(EmailStart, req.body).email);
    if (!email) throw badRequest("invalid_email", "That doesn't look like an email address.");

    const code = generateCode();
    const codeId = await issueCode(ctx.sql, ctx.codeKey, "email", email, code);
    const exchange = await createExchangeCode(ctx.sql, { kind: "magic_link", authCodeId: codeId, ttlSeconds: CODE_TTL_MINUTES * 60 });
    const deepLink = `${deepLinkBase}?code=${exchange}`;
    const magicLink = `${ctx.config.apiUrl}/auth/magic?code=${exchange}`;
    try {
      const brand = await emailBrand(ctx);
      const mail = renderSignInEmail({ code, magicLink, deepLink, expiresMinutes: CODE_TTL_MINUTES }, brand);
      await mailer.send({ from: mailFrom(ctx, brand.name), to: email, ...mail });
    } catch (err) {
      await deleteCode(ctx.sql, codeId);
      req.log.warn({ err: { message: (err as Error).message } }, "sign-in email delivery failed");
      throw deliveryFailed();
    }
    return { ok: true };
  });

  app.post("/auth/phone/start", { config: limit(10, "15 minutes") }, async (req) => {
    const sms = ctx.sms;
    if (!sms) throw notFound("Phone sign-in is not enabled on this server.");
    const phone = normalisePhone(parse(PhoneStart, req.body).phone);
    if (!phone) throw badRequest("invalid_phone", "Use the international format, e.g. +1 415 555 0100.");

    const code = sms.kind === "local" ? generateCode() : null;
    const codeId = await issueCode(ctx.sql, ctx.codeKey, "phone", phone, code);
    try {
      if (sms.kind === "local") await sms.deliver(phone, code as string);
      else await sms.start(phone);
    } catch (err) {
      await deleteCode(ctx.sql, codeId);
      req.log.warn({ err: { message: (err as Error).message } }, "sign-in sms delivery failed");
      throw deliveryFailed();
    }
    return { ok: true };
  });

  app.post("/auth/code/verify", { config: limit(30, "15 minutes") }, async (req): Promise<LoginResult> => {
    const body = parse(CodeVerify, req.body);
    const channel: CodeChannel = body.target.includes("@") ? "email" : "phone";
    const target = channel === "email" ? normaliseEmail(body.target) : normalisePhone(body.target);
    if (!target) throw invalidCode();

    const row = await takeAttempt(ctx.sql, channel, target);
    let ok: boolean;
    if (row.code_hash === null) {
      ok = ctx.sms?.kind === "verify" ? await ctx.sms.check(target, body.code) : false;
    } else {
      ok = codeMatches(ctx.codeKey, channel, target, body.code, row.code_hash);
    }
    if (!ok) {
      const left = MAX_ATTEMPTS - row.attempts;
      throw badRequest("invalid_code", left > 0 ? `That code is wrong. ${left} ${left === 1 ? "try" : "tries"} left.` : "That code is wrong. Request a new one.");
    }
    if (!(await consumeCode(ctx.sql, row.id))) throw invalidCode();
    return completeSignIn(ctx, identityFor(channel, target), req);
  });

  app.post("/auth/exchange", { config: limit(30, "15 minutes") }, async (req): Promise<LoginResult> => {
    const { code } = parse(ExchangeCode, req.body);
    const expired = badRequest("invalid_code", "This sign-in link has expired or was already used.");
    const row = await redeemExchangeCode(ctx.sql, code);
    if (!row) throw expired;
    if (row.kind === "magic_link") {
      const used = row.auth_code_id ? await consumeCode(ctx.sql, row.auth_code_id) : null;
      if (!used) throw expired;
      return completeSignIn(ctx, identityFor(used.channel, used.target), req);
    }
    if (!row.identity) throw expired;
    return completeSignIn(ctx, row.identity, req);
  });

  // The email button links here (https), and this page opens w4://auth?code=…
  // Mail clients often strip custom-scheme links, so we never put one in a button.
  app.get("/auth/magic", { config: limit(60, "15 minutes") }, async (req, reply) => {
    const { code } = parse(z.object({ code: z.string().regex(EXCHANGE_CODE) }), req.query);
    return reply
      .headers({
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' ${apiOrigin}; frame-ancestors 'none'`,
      })
      .send(renderMagicLinkPage(`${deepLinkBase}?code=${code}`, await emailBrand(ctx)));
  });

  registerDevHooks(app, ctx);
}

/** Local development only: read the last console-SMS code (used by scripts/smoke.mjs). */
function registerDevHooks(app: FastifyInstance, ctx: AppContext): void {
  const sms = ctx.sms;
  if (ctx.config.isProduction || ctx.config.sms.driver !== "console" || sms?.kind !== "local") return;
  app.get("/dev/sms/latest", async (req) => {
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.ip)) throw forbidden("dev_only", "Local requests only.");
    const { to } = parse(z.object({ to: z.string() }), req.query);
    const phone = normalisePhone(to);
    const latest = phone ? sms.latest(phone) : null;
    if (!latest) throw notFound("No code was sent to that number.");
    return latest;
  });
}
