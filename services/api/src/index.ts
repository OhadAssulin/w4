// Web4 API service entrypoint.
import { buildApp } from "./app.js";
import { purgeExpiredAuth } from "./auth/codes.js";
import { loadConfig } from "./config.js";
import { createContext } from "./context.js";
import { connect } from "./db/connection.js";
import { migrate } from "./db/migrate.js";
import { seedRegistry } from "./seed/index.js";
import { refreshContactHashes } from "./social/contact-hash.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const sql = connect(config.databaseUrl);
  const ctx = createContext(config, sql);
  const app = await buildApp(ctx);

  const applied = await migrate(sql);
  const seeded = await seedRegistry(sql);
  const rehashed = await refreshContactHashes(sql, config.contactPepper);
  app.log.info({ migrations: applied, seeded, rehashed }, "database ready");
  app.log.info(
    {
      email: ctx.mailer !== null,
      emailDirect: config.emailDirect,
      sms: config.sms.driver,
      oidc: [...ctx.oidc.keys()],
      rateLimits: config.rateLimits,
    },
    "sign-in providers",
  );
  if (config.emailDirect) app.log.warn("EMAIL_SIGNIN=direct: anyone can sign in with any email address, no code required");

  await app.listen({ host: config.host, port: config.port });

  const purge = setInterval(() => {
    purgeExpiredAuth(sql).catch((err: Error) => app.log.warn({ err: { message: err.message } }, "purge failed"));
  }, 60 * 60_000);
  purge.unref();

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    app.log.info({ signal }, "shutting down");
    clearInterval(purge);
    await app.close();
    await sql.end({ timeout: 5 });
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
