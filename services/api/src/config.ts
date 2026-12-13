// Environment configuration, validated once at startup.
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const secret = (name: string, min = 32) =>
  z.string({ error: `${name} is required` }).min(min, `${name} must be at least ${min} characters`);

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v : undefined));

const csv = (fallback: string) =>
  z
    .string()
    .optional()
    .transform((v) =>
      (v && v.trim() !== "" ? v : fallback)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );

const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  RATE_LIMITS: z
    .enum(["on", "off"])
    .default("on")
    .transform((v) => v === "on"),

  DATABASE_URL: z.string().url(),
  HOMESERVER_URL: z.string().url(),
  /** URL clients use for the homeserver (defaults to HOMESERVER_URL). */
  HOMESERVER_PUBLIC_URL: optional.pipe(z.string().url().optional()),
  /**
   * The proxy in front of the API also serves /_matrix (infra/caddy). Clients that come
   * through it get its origin as their homeserver, so LAN, Tailscale and localhost all work.
   * Needs TRUST_PROXY=true.
   */
  HOMESERVER_SAME_ORIGIN: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SERVER_NAME: z.string().min(1),
  API_URL: z.string().url(),

  JWT_SECRET: secret("JWT_SECRET"),
  API_SESSION_SECRET: secret("API_SESSION_SECRET"),
  GATEWAY_SHARED_SECRET: secret("GATEWAY_SHARED_SECRET"),
  CONTACT_PEPPER: secret("CONTACT_PEPPER", 16),

  // The iPhone app's web view has the origin capacitor://localhost; the Android app's, https://localhost.
  CORS_ORIGINS: csv("http://localhost:5173,capacitor://localhost,https://localhost,http://localhost:5180"),
  /** Where OIDC/magic-link flows may send people back to. */
  AUTH_REDIRECTS: csv("w4://auth"),

  /** Where Synapse reaches the API from inside Docker (its invite policy module uses it too). */
  W4_POLICY_API_URL: optional.pipe(z.string().url().optional()),
  /** Push gateway URL Synapse's pushers call (default: W4_POLICY_API_URL + /_matrix/push/v1/notify). */
  PUSH_GATEWAY_URL: optional.pipe(z.string().url().optional()),

  /** LiveKit (calls). Without both, POST /calls/token reports calls as disabled. */
  LIVEKIT_API_KEY: optional,
  LIVEKIT_API_SECRET: optional,

  SMTP_URL: optional,
  /** Sender of sign-in emails; default "<brand name> <hello@w4.local>". */
  MAIL_FROM: optional,
  /** Brand folder (name, logo, colours): see docs/branding.md. Default ~/.w4/brand. */
  W4_BRAND_DIR: optional,
  /**
   * "direct": email sign-in without a code (pre-1.0 convenience, anyone can sign in as any email).
   * "code": email a 6-digit code + magic link. Defaults to "direct" in development only.
   */
  EMAIL_SIGNIN: optional.pipe(z.enum(["code", "direct"]).optional()),

  SMS_DRIVER: optional.pipe(z.enum(["console", "twilio", "none"]).optional()),
  TWILIO_ACCOUNT_SID: optional,
  TWILIO_AUTH_TOKEN: optional,
  TWILIO_VERIFY_SERVICE_SID: optional,

  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  APPLE_CLIENT_ID: optional,
  APPLE_TEAM_ID: optional,
  APPLE_KEY_ID: optional,
  APPLE_PRIVATE_KEY: optional,
});

export type SmsDriverName = "console" | "twilio" | "none";

export interface Config {
  env: "development" | "test" | "production";
  isProduction: boolean;
  host: string;
  port: number;
  logLevel: string;
  trustProxy: boolean;
  rateLimits: boolean;
  databaseUrl: string;
  homeserverUrl: string;
  homeserverPublicUrl: string;
  homeserverSameOrigin: boolean;
  serverName: string;
  apiUrl: string;
  jwtSecret: string;
  sessionSecret: string;
  gatewaySecret: string;
  contactPepper: string;
  corsOrigins: string[];
  authRedirects: string[];
  /** `from` null: the brand's name at hello@w4.local. */
  smtp: { url: string; from: string | null } | null;
  /** Where the brand (name, logo, colours) is read from. */
  brandDir: string;
  livekit: { apiKey: string; apiSecret: string } | null;
  /** Email sign-in skips the code: the address alone signs you in. */
  emailDirect: boolean;
  sms:
    | { driver: "console" }
    | { driver: "twilio"; accountSid: string; authToken: string; serviceSid: string }
    | { driver: "none" };
  google: { clientId: string; clientSecret: string } | null;
  apple: { clientId: string; teamId: string; keyId: string; privateKey: string } | null;
  /** What the Mac app's Synapse pusher calls (POST /_matrix/push/v1/notify on this API, as Synapse sees it). */
  pushGatewayUrl: string;
}

const trimSlash = (url: string) => url.replace(/\/+$/, "");

function smsConfig(env: z.infer<typeof Env>): Config["sms"] {
  const twilio =
    env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID
      ? {
          driver: "twilio" as const,
          accountSid: env.TWILIO_ACCOUNT_SID,
          authToken: env.TWILIO_AUTH_TOKEN,
          serviceSid: env.TWILIO_VERIFY_SERVICE_SID,
        }
      : null;
  const driver: SmsDriverName =
    env.SMS_DRIVER ?? (twilio ? "twilio" : env.NODE_ENV === "production" ? "none" : "console");
  if (driver === "twilio") {
    if (!twilio) throw new Error("SMS_DRIVER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID");
    return twilio;
  }
  if (driver === "console" && env.NODE_ENV === "production") {
    throw new Error("SMS_DRIVER=console prints codes to the log and is not allowed in production");
  }
  return { driver };
}

function appleConfig(env: z.infer<typeof Env>): Config["apple"] {
  const { APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY } = env;
  if (!APPLE_CLIENT_ID || !APPLE_TEAM_ID || !APPLE_KEY_ID || !APPLE_PRIVATE_KEY) return null;
  // Keys pasted into .env files usually carry literal "\n" sequences.
  return { clientId: APPLE_CLIENT_ID, teamId: APPLE_TEAM_ID, keyId: APPLE_KEY_ID, privateKey: APPLE_PRIVATE_KEY.replace(/\\n/g, "\n") };
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  const env = parsed.data;
  const homeserverUrl = trimSlash(env.HOMESERVER_URL);
  return {
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === "production",
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    trustProxy: env.TRUST_PROXY,
    rateLimits: env.RATE_LIMITS,
    databaseUrl: env.DATABASE_URL,
    homeserverUrl,
    homeserverPublicUrl: trimSlash(env.HOMESERVER_PUBLIC_URL ?? homeserverUrl),
    homeserverSameOrigin: env.HOMESERVER_SAME_ORIGIN && env.TRUST_PROXY,
    serverName: env.SERVER_NAME,
    apiUrl: trimSlash(env.API_URL),
    jwtSecret: env.JWT_SECRET,
    sessionSecret: env.API_SESSION_SECRET,
    gatewaySecret: env.GATEWAY_SHARED_SECRET,
    contactPepper: env.CONTACT_PEPPER,
    corsOrigins: env.CORS_ORIGINS,
    authRedirects: env.AUTH_REDIRECTS,
    smtp: env.SMTP_URL ? { url: env.SMTP_URL, from: env.MAIL_FROM ?? null } : null,
    brandDir: env.W4_BRAND_DIR ?? join(homedir(), ".w4", "brand"),
    livekit: env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET ? { apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET } : null,
    emailDirect: (env.EMAIL_SIGNIN ?? (env.NODE_ENV === "development" ? "direct" : "code")) === "direct",
    sms: smsConfig(env),
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
        : null,
    apple: appleConfig(env),
    pushGatewayUrl: env.PUSH_GATEWAY_URL ?? `${trimSlash(env.W4_POLICY_API_URL ?? "http://host.docker.internal:8787")}/_matrix/push/v1/notify`,
  };
}
