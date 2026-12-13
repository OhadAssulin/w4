#!/usr/bin/env node
// Generates local dev secrets (.env files) and the Synapse config.
// Safe to re-run: existing secrets are kept.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");
const secret = () => randomBytes(32).toString("base64url");

function readEnv(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(
    readFileSync(path, "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}

const env = {
  SERVER_NAME: "w4.local",
  PUBLIC_BASEURL: "http://localhost:8008/",
  HOMESERVER_URL: "http://localhost:8008",
  POSTGRES_PASSWORD: secret(),
  DATABASE_URL: "",
  JWT_SECRET: secret(),
  MACAROON_SECRET: secret(),
  FORM_SECRET: secret(),
  REGISTRATION_SECRET: secret(),
  API_SESSION_SECRET: secret(),
  CONTACT_PEPPER: secret(),
  GATEWAY_SHARED_SECRET: secret(),
  API_URL: "http://localhost:8787",
  GATEWAY_URL: "http://localhost:8788",
  SMTP_URL: "smtp://localhost:1025",
  SMS_DRIVER: "console",
  LIVEKIT_API_KEY: `w4${randomBytes(6).toString("hex")}`,
  LIVEKIT_API_SECRET: secret(),
  // infra/caddy fronts the API and Synapse on one origin (docs/hosting.md).
  TRUST_PROXY: "true",
  HOMESERVER_SAME_ORIGIN: "true",
  ...readEnv(envPath),
};
env.DATABASE_URL ||= `postgres://w4:${env.POSTGRES_PASSWORD}@localhost:5433/w4`;
// Without MAIL_FROM the sender is named after the brand (docs/branding.md); older setups wrote W4's.
if (env.MAIL_FROM === "W4 <hello@w4.local>") delete env.MAIL_FROM;
// Where Synapse's invite policy module reaches the API (from inside Docker).
env.W4_POLICY_API_URL ||= "http://host.docker.internal:8787";
// The private range Synapse may call for push (the API's gateway on the Docker host):
// Docker Desktop and Colima on macOS put the host in 192.168/16, Linux's docker0 in 172.16/12.
env.W4_PUSH_GATEWAY_RANGE ||= process.platform === "darwin" ? "192.168.0.0/16" : "172.16.0.0/12";

writeFileSync(envPath, Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
writeFileSync(join(root, "infra/.env"), `POSTGRES_PASSWORD=${env.POSTGRES_PASSWORD}\n`);

const dataDir = join(root, "infra/data/synapse");
mkdirSync(dataDir, { recursive: true });
let cfg = readFileSync(join(root, "infra/synapse/homeserver.template.yaml"), "utf8");
cfg = cfg.replace(/\{\{(\w+)\}\}/g, (_, k) => env[k] ?? "");
writeFileSync(join(dataDir, "homeserver.yaml"), cfg);
copyFileSync(join(root, "infra/synapse/log.config"), join(dataDir, "log.config"));

// LiveKit runs on the host (pnpm dev:livekit): Docker on macOS can't forward its UDP media port.
const livekit = readFileSync(join(root, "infra/livekit/livekit.template.yaml"), "utf8").replace(/\{\{(\w+)\}\}/g, (_, k) => env[k] ?? "");
writeFileSync(join(root, "infra/data/livekit.yaml"), livekit, { mode: 0o600 });
console.log("Dev environment ready: .env, infra/.env, infra/data/synapse/homeserver.yaml, infra/data/livekit.yaml");
