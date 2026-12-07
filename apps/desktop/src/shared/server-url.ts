// Turns what someone types for "Server" into a W4 server origin.
// The server is one origin (infra/caddy): the API at /, Matrix at /_matrix.

/** Port the W4 entry point listens on when hosted without a domain. */
export const DEFAULT_SERVER_PORT = 8080;

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * "192.168.1.20" → "http://192.168.1.20:8080", "w4.example.com" → "https://w4.example.com".
 * Returns null when it isn't a usable http(s) address.
 */
export function normalizeServerUrl(input: string): string | null {
  const raw = input.trim().replace(/\/+$/, "");
  if (!raw || raw.length > 200 || /\s/.test(raw)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  let url: URL;
  try {
    url = new URL(hasScheme ? raw : `http://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
  const host = url.hostname;
  const local = IPV4.test(host) || host === "localhost" || host.endsWith(".local") || !host.includes(".");
  if (!hasScheme && !local) url.protocol = "https:";
  if (!hasScheme && local && !url.port) url.port = String(DEFAULT_SERVER_PORT);
  return url.origin;
}

/** Where calls connect (LiveKit signalling) on a W4 server: through its entry point. */
export function callsUrlFor(server: string): string {
  return `${server.replace(/^http/, "ws")}/livekit/sfu`;
}

/** True when the origin answers like a W4 server (API through the entry point). */
export async function isW4Server(origin: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/auth/providers`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return false;
    const body = (await res.json()) as { oidc?: unknown };
    return Array.isArray(body.oidc);
  } catch {
    return false;
  }
}

/** Short label for the UI: "192.168.1.20:8080", "w4.example.com". */
export function serverLabel(origin: string): string {
  return origin.replace(/^https?:\/\//, "");
}
