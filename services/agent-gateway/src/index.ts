// Web4 agent gateway: runs every hosted and webhook agent as its own
// end-to-end encrypted Matrix participant.
import { bridgeMatrixLogs, createLogger } from "@w4/agent-sdk";
import { loadConfig } from "./config.js";
import { ProviderRegistry } from "./llm/index.js";
import { CapabilityRegistry } from "./capabilities/registry.js";
import { ApiRegistry } from "./registry/api.js";
import { DevFixtureRegistry, FallbackRegistry } from "./registry/dev.js";
import type { RegistrySource } from "./registry/types.js";
import { Supervisor } from "./supervisor.js";
import { startServer } from "./server.js";

const config = loadConfig();
const log = createLogger({ agent: "gateway" });
bridgeMatrixLogs(log.child({ module: "matrix" }));

let source: RegistrySource = new ApiRegistry(config.apiUrl, config.sharedSecret, log);
if (config.devFallback) {
  log.warn("DEV FALLBACK ENABLED: fixtures and locally minted JWTs are used whenever the API is unreachable. Never enable this in production.");
  const dev = new DevFixtureRegistry(config.devFixturePath, config.jwtSecret, config.homeserverUrl, config.serverName);
  source = new FallbackRegistry(source, dev, (kind, err) =>
    log.warn(kind === "api" ? "registry: using the API" : "registry: API unreachable, using dev fixtures", err ? { error: String((err as Error).message) } : {}),
  );
} else if (!config.sharedSecret) {
  log.error("GATEWAY_SHARED_SECRET is not set; the API will reject the gateway");
}

const providers = new ProviderRegistry({
  anthropicFallbacks: config.anthropicFallbacks,
  onRetry: (err, attempt, delayMs) => log.warn("LLM call failed, retrying", { attempt, delayMs: Math.round(delayMs), error: String((err as Error)?.message ?? err).slice(0, 200) }),
});
const capabilities = new CapabilityRegistry(source, log, { webSearch: config.webSearch });
const supervisor = new Supervisor(source, {
  storeDir: config.storeDir,
  refreshMs: config.refreshMs,
  only: config.only,
  log,
  hosted: { providers, capabilities, defaultModel: config.defaultModel, fastModel: config.fastModel, log },
});

const server = startServer(config.port, config.host, supervisor, () => ({
  registry: source.kind,
  defaultModel: config.defaultModel,
  fastModel: config.fastModel,
}));
log.info("gateway listening", { port: config.port, registry: config.devFallback ? "api (dev fallback on)" : "api", models: `${config.defaultModel} / ${config.fastModel}` });

void supervisor.start();

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info("shutting down", { signal });
  server.close();
  await supervisor.stop().catch(() => undefined);
  await capabilities.closeAll().catch(() => undefined);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => log.error("unhandled rejection", { error: String((err as Error)?.message ?? err) }));
