// Checks on developer-supplied endpoints (webhooks, MCP servers).
import { isIP } from "node:net";

const PRIVATE_V4 = [
  [0x0a000000, 8], // 10.0.0.0/8
  [0x7f000000, 8], // 127.0.0.0/8
  [0xa9fe0000, 16], // 169.254.0.0/16 (link-local, cloud metadata)
  [0xac100000, 12], // 172.16.0.0/12
  [0xc0a80000, 16], // 192.168.0.0/16
  [0x64400000, 10], // 100.64.0.0/10 (CGNAT)
  [0x00000000, 8], // 0.0.0.0/8
] as const;

function isPrivateV4(ip: string): boolean {
  const n = ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
  return PRIVATE_V4.some(([base, bits]) => n >>> (32 - bits) === base >>> (32 - bits));
}

function isPrivateHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  const kind = isIP(h);
  if (kind === 4) return isPrivateV4(h);
  if (kind === 6) {
    if (h === "::1" || h === "::") return true;
    if (/^f[cd]/.test(h) || /^fe[89ab]/.test(h)) return true; // unique-local, link-local
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    return mapped?.[1] ? isPrivateV4(mapped[1]) : false;
  }
  return false;
}

/**
 * Returns a problem description, or null when the URL is acceptable.
 * Production: https only, no private/loopback hosts. Development also allows http.
 */
export function endpointProblem(raw: string, isProduction: boolean): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "must be a valid URL";
  }
  if (url.username || url.password) return "must not contain credentials";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && !isProduction)) return "must use https";
  if (isProduction && isPrivateHost(url.hostname)) return "must be a public host";
  return null;
}
