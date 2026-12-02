// Which Web4 server this app talks to, chosen on the welcome screen.
// Stored in userData/server.json; W4_API_URL / W4_HOMESERVER_URL still win (dev, tests).
import { app } from "electron";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeServerUrl } from "../shared/server-url";

const file = () => join(app.getPath("userData"), "server.json");

/** The saved server origin, or null for this computer (localhost). */
export function savedServer(): string | null {
  try {
    if (!existsSync(file())) return null;
    const { url } = JSON.parse(readFileSync(file(), "utf8")) as { url?: unknown };
    return typeof url === "string" ? normalizeServerUrl(url) : null;
  } catch {
    return null;
  }
}

export function saveServer(origin: string | null): void {
  if (origin === null) rmSync(file(), { force: true });
  else writeFileSync(file(), JSON.stringify({ url: origin }, null, 2));
}

/** True when the origin answers like a Web4 server (API through the entry point). */
export async function isWeb4Server(origin: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/auth/providers`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return false;
    const body = (await res.json()) as { oidc?: unknown };
    return Array.isArray(body.oidc);
  } catch {
    return false;
  }
}
