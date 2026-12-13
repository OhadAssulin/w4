// Everything a route needs, created once at startup (and replaced with fakes in tests).
import type { Config } from "./config.js";
import type { Db } from "./db/connection.js";
import { SessionResolver } from "./http/auth.js";
import { deriveKey, SecretBox } from "./lib/crypto.js";
import { createMatrixApi, type MatrixApi } from "./matrix/client.js";
import { createMatrixTokenIssuer, type MatrixTokenIssuer } from "./auth/jwt.js";
import { createSmtpMailer, type Mailer } from "./auth/mailer.js";
import { createSmsChannel, type SmsChannel } from "./auth/sms.js";
import { configuredProviders, type OidcProvider, type OidcProviderId } from "./auth/oidc-providers.js";
import { EventBus } from "./social/events.js";
import { PushBus } from "./push/bus.js";
import { simulatedBilling, type BillingProvider } from "./registry/billing.js";
import { createBrandSource, type BrandSource } from "./branding/source.js";

export interface AppContext {
  config: Config;
  sql: Db;
  matrix: MatrixApi;
  sessions: SessionResolver;
  tokens: MatrixTokenIssuer;
  mailer: Mailer | null;
  sms: SmsChannel | null;
  oidc: Map<OidcProviderId, OidcProvider>;
  bus: EventBus;
  /** Pushes from Synapse on their way to the devices' streams. */
  push: PushBus;
  /** Seals webhook signing secrets at rest. */
  secrets: SecretBox;
  /** HMAC key for sign-in codes. */
  codeKey: Buffer;
  /** Charges for paid agents (simulated until payments ship). */
  billing: BillingProvider;
  /** Name, logo and colours (the brand folder, or W4's). */
  brand: BrandSource;
}

export type ContextOverrides = Partial<Omit<AppContext, "config" | "sql" | "sessions">>;

export function createContext(
  config: Config,
  sql: Db,
  overrides: ContextOverrides = {},
  print: (line: string) => void = (line) => console.log(line),
): AppContext {
  const matrix = overrides.matrix ?? createMatrixApi(config.homeserverUrl);
  return {
    config,
    sql,
    matrix,
    sessions: new SessionResolver(sql, matrix, config.serverName),
    tokens: overrides.tokens ?? createMatrixTokenIssuer(config.jwtSecret),
    mailer: overrides.mailer !== undefined ? overrides.mailer : config.smtp ? createSmtpMailer(config.smtp.url, config.smtp.from) : null,
    sms: overrides.sms !== undefined ? overrides.sms : createSmsChannel(config.sms, print),
    oidc: overrides.oidc ?? configuredProviders(config),
    bus: overrides.bus ?? new EventBus(),
    push: overrides.push ?? new PushBus(),
    secrets: overrides.secrets ?? new SecretBox(deriveKey(config.sessionSecret, "webhook-secret/v1")),
    codeKey: overrides.codeKey ?? deriveKey(config.sessionSecret, "auth-code/v1"),
    billing: overrides.billing ?? simulatedBilling(),
    brand: overrides.brand ?? createBrandSource(config.brandDir),
  };
}
