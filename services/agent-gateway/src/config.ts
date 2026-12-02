// Gateway configuration from the environment (/.env in development).
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, "../../..");

const flag = (v: string | undefined) => /^(1|on|true|yes)$/i.test(v ?? "");

export interface GatewayConfig {
  port: number;
  /** Interface for the status server (/health, /agents). Local only by default. */
  host: string;
  apiUrl: string;
  sharedSecret: string;
  homeserverUrl: string;
  serverName: string;
  storeDir: string;
  refreshMs: number;
  defaultModel: string;
  fastModel: string;
  anthropicFallbacks: boolean;
  webSearch: boolean;
  /** DEV ONLY: fixtures + locally minted JWTs when the API is unreachable. */
  devFallback: boolean;
  devFixturePath: string;
  jwtSecret: string;
  /** Only run these agent ids (comma list), e.g. for debugging. */
  only: string[] | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const gatewayUrl = env.GATEWAY_URL ? new URL(env.GATEWAY_URL) : null;
  return {
    port: Number(env.GATEWAY_PORT ?? gatewayUrl?.port ?? 8788),
    host: env.GATEWAY_HOST ?? "127.0.0.1",
    apiUrl: env.API_URL ?? "http://localhost:8787",
    sharedSecret: env.GATEWAY_SHARED_SECRET ?? "",
    homeserverUrl: env.HOMESERVER_URL ?? "http://localhost:8008",
    serverName: env.SERVER_NAME ?? "w4.local",
    storeDir: env.W4_AGENT_STORE_DIR ?? join(REPO_ROOT, ".w4-agent-store"),
    refreshMs: Number(env.W4_GATEWAY_REFRESH_MS ?? 30_000),
    defaultModel: env.W4_DEFAULT_MODEL ?? "anthropic:claude-opus-5-5",
    fastModel: env.W4_FAST_MODEL ?? "anthropic:claude-haiku-5-5",
    anthropicFallbacks: flag(env.W4_ANTHROPIC_FALLBACKS),
    webSearch: flag(env.W4_WEB_SEARCH),
    devFallback: flag(env.W4_GATEWAY_DEV_FALLBACK),
    devFixturePath: env.W4_GATEWAY_DEV_FIXTURE ?? join(REPO_ROOT, "services/agent-gateway/fixtures/dev-registry.json"),
    jwtSecret: env.JWT_SECRET ?? "",
    only: env.W4_GATEWAY_ONLY ? env.W4_GATEWAY_ONLY.split(",").map((s) => s.trim()).filter(Boolean) : null,
  };
}
