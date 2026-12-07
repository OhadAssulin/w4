// Which saved logins fit a page, like Chrome's signon realms:
//  exact  same scheme, host and port (a login saved on http:// also fits https://, never the reverse)
//  site   the same registrable domain (public suffix list, private suffixes too:
//         a.github.io and b.github.io are different sites), e.g. login.example.com
//         for www.example.com. Offered with the host it's from.
// IP addresses and localhost match exactly only; non-web origins (android://) never.
import { getDomain } from "tldts";

export type MatchKind = "exact" | "site";

interface Parsed {
  scheme: "http:" | "https:";
  host: string;
  hostname: string;
}

function parse(origin: string): Parsed | null {
  try {
    const u = new URL(origin);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return { scheme: u.protocol, host: u.host, hostname: u.hostname };
  } catch {
    return null;
  }
}

const isIp = (hostname: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith("[");
const site = (hostname: string) => (isIp(hostname) || hostname === "localhost" ? null : getDomain(hostname, { allowPrivateDomains: true }));

/** How a login saved for `saved` fits a page on `page` (both origins), or null. */
export function matchOrigin(saved: string, page: string): MatchKind | null {
  const s = parse(saved);
  const p = parse(page);
  if (!s || !p) return null;
  // https logins never go to an http page.
  if (s.scheme === "https:" && p.scheme === "http:") return null;
  const samePort = s.scheme === p.scheme ? s.host === p.host : s.hostname === p.hostname && !s.host.includes(":") && !p.host.includes(":");
  if (samePort) return "exact";
  const a = site(s.hostname);
  return a !== null && a === site(p.hostname) ? "site" : null;
}

/** The best way any of `origins` fits `page`: exact beats site. */
export function bestMatch(origins: readonly string[], page: string): { kind: MatchKind; origin: string } | null {
  let best: { kind: MatchKind; origin: string } | null = null;
  for (const origin of origins) {
    const kind = matchOrigin(origin, page);
    if (kind === "exact") return { kind, origin };
    if (kind && !best) best = { kind, origin };
  }
  return best;
}
