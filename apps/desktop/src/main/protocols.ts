// Custom protocols:
//  app://web4/…   serves the UI bundle in production (a real origin, so fetch()
//                 of the crypto WebAssembly and IndexedDB work, with a strict CSP).
//  w4app://doc/…  serves each MCP App document from an isolated origin with the
//                 CSP its card declares (srcdoc would inherit the UI's policy).
import { net, protocol } from "electron";
import { randomUUID } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import type { AppDocument } from "../shared/ipc";
import { appCsp } from "./security";

export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
    { scheme: "w4app", privileges: { standard: true, secure: true } },
  ]);
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
};

export function handleAppProtocol(rendererDir: string, csp: string): void {
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
    if (url.host !== "web4" || rel.startsWith("..")) return new Response("Not found", { status: 404 });
    const path = join(rendererDir, rel || "index.html");
    const res = await net.fetch(pathToFileURL(path).toString());
    if (!res.ok) return new Response("Not found", { status: 404 });
    const headers = new Headers({ "Content-Type": MIME[extname(path)] ?? "application/octet-stream" });
    if (path.endsWith(".html")) headers.set("Content-Security-Policy", csp);
    return new Response(res.body, { status: 200, headers });
  });
}

const docs = new Map<string, AppDocument>();

export function registerAppDocument(doc: AppDocument): string {
  const id = randomUUID();
  docs.set(id, doc);
  return `w4app://doc/${id}`;
}

export function releaseAppDocument(url: string): void {
  const id = url.match(/^w4app:\/\/doc\/([\w-]+)/)?.[1];
  if (id) docs.delete(id);
}

export function handleW4AppProtocol(): void {
  protocol.handle("w4app", (request) => {
    const id = new URL(request.url).pathname.replace(/^\//, "");
    const doc = docs.get(id);
    if (!doc) return new Response("This app is no longer open.", { status: 404 });
    return new Response(doc.html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": appCsp(doc.connectDomains, doc.resourceDomains),
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  });
}
