// A page's address as a browser's bar shows it (pure).

/** "nber.org" and "/research/…" (in ink, then muted): https:// and www. go, as in browsers; http:// stays, muted. */
export function splitAddress(url: string): { lead: string; host: string; rest: string } {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return { lead: "", host: "", rest: url };
    const path = u.pathname === "/" && !u.search && !u.hash ? "" : `${u.pathname}${u.search}${u.hash}`;
    let rest = path;
    try {
      rest = decodeURI(path);
    } catch {
      // Not valid percent-encoding: shown as it is.
    }
    return { lead: u.protocol === "http:" ? "http://" : "", host: u.host.replace(/^www\./, ""), rest };
  } catch {
    return { lead: "", host: "", rest: url };
  }
}
