// Gateway HTTP: /health and /agents (status only, never secrets).
import { createServer, type Server } from "node:http";
import type { Supervisor } from "./supervisor.js";

export function startServer(port: number, host: string, supervisor: Supervisor, info: () => Record<string, unknown>): Server {
  const startedAt = Date.now();
  const server = createServer((req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body, null, 2));
    };
    const path = (req.url ?? "/").split("?")[0];
    if (req.method !== "GET") return send(405, { error: "method_not_allowed" });
    if (path === "/health") {
      const agents = supervisor.summaries();
      const running = agents.filter((a) => a.status?.state === "running").length;
      return send(200, {
        ok: true,
        uptimeS: Math.round((Date.now() - startedAt) / 1000),
        agents: agents.length,
        running,
        lastRefreshAt: supervisor.lastRefreshAt,
        lastRefreshError: supervisor.lastRefreshError,
        ...info(),
      });
    }
    if (path === "/agents") return send(200, { agents: supervisor.summaries() });
    return send(404, { error: "not_found" });
  });
  server.listen(port, host);
  return server;
}
