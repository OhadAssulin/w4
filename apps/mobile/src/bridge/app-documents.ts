// MCP App documents: each runs in a sandboxed iframe (no allow-same-origin, so an
// opaque origin) from a blob: URL, with the card's CSP as the first <meta> tag.
// Anything the app adds later can only tighten that policy.
import type { AppDocument } from "../../../desktop/src/shared/ipc";
import { appCsp } from "../../../desktop/src/shared/app-csp";

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export function registerAppDocument(doc: AppDocument): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(appCsp(doc.connectDomains, doc.resourceDomains))}"><meta name="referrer" content="no-referrer">`;
  const html = /<head[^>]*>/i.test(doc.html) ? doc.html.replace(/<head[^>]*>/i, (m) => `${m}${meta}`) : `<!doctype html><head>${meta}</head>${doc.html}`;
  return URL.createObjectURL(new Blob([html], { type: "text/html" }));
}

export function releaseAppDocument(url: string): void {
  if (url.startsWith("blob:")) URL.revokeObjectURL(url);
}
