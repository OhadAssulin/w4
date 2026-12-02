// Content Security Policy for an MCP App document (desktop: response header; iPhone: <meta>).

export const DOMAIN = /^https:\/\/(\*\.)?[a-z0-9.-]+(:\d{1,5})?$/i;

/** CSP for an app document: no network unless the card declares domains. */
export function appCsp(connectDomains: string[], resourceDomains: string[]): string {
  const res = resourceDomains.filter((d) => DOMAIN.test(d)).join(" ");
  const connect = connectDomains.filter((d) => DOMAIN.test(d)).join(" ") || "'none'";
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${res}`.trim(),
    `style-src 'unsafe-inline' ${res}`.trim(),
    `img-src data: blob: ${res}`.trim(),
    `font-src data: ${res}`.trim(),
    `media-src data: blob: ${res}`.trim(),
    `connect-src ${connect}`,
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}
