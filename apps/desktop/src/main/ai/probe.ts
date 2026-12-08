// Testing a connection: list what it serves. LiteLLM answers /v1/model/info (aliases, the models behind them,
// modes and windows); other OpenAI-compatible proxies and the direct APIs answer /v1/models. No Electron
// here: the phone bridge runs it too.

import { ANTHROPIC_VERSION, apiUrl, buildCatalog, catalogFromLiteLlm, catalogFromModelList, type AiConnection, type CatalogModel, type Fetch, type Vendor } from "@w4/ai";

export type ProbeResult = { ok: true; catalog: CatalogModel[] } | { ok: false; rejected: boolean; message: string };

const PROBE_TIMEOUT_MS = 15_000;

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

async function getJson(fetch: Fetch, url: string, headers: Record<string, string>): Promise<{ status: number; json: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: "GET", headers: { accept: "application/json", ...headers }, signal: ctrl.signal });
    return { status: res.status, json: res.ok ? await res.json().catch(() => null) : null };
  } finally {
    clearTimeout(timer);
  }
}

/** `rejected`: what to say when the credentials were refused (401/403). */
function failure(status: number, url: string, rejected: string): ProbeResult {
  if (status === 401 || status === 403) return { ok: false, rejected: true, message: rejected };
  return { ok: false, rejected: false, message: `${hostOf(url)} answered ${status}.` };
}

const PROXY_REJECTED = "The proxy rejected the token.";

function unreachable(url: string): ProbeResult {
  return { ok: false, rejected: false, message: `Couldn't reach ${hostOf(url)}.` };
}

/** This device's proxy: LiteLLM's model info, or a plain model list from another OpenAI-compatible proxy. */
export async function probeProxy(conn: AiConnection, fetch: Fetch): Promise<ProbeResult> {
  const auth = { authorization: `Bearer ${conn.key}` };
  const infoUrl = apiUrl(conn.baseUrl, "/model/info");
  try {
    const info = await getJson(fetch, infoUrl, auth);
    if (info.status === 200) return { ok: true, catalog: catalogFromLiteLlm(info.json) };
    if (info.status !== 404) return failure(info.status, infoUrl, PROXY_REJECTED);
    const listUrl = apiUrl(conn.baseUrl, "/models");
    const list = await getJson(fetch, listUrl, auth);
    if (list.status !== 200) return failure(list.status, listUrl, PROXY_REJECTED);
    const ids = ((list.json as { data?: { id?: unknown }[] })?.data ?? []).flatMap((m) => (typeof m.id === "string" ? [m.id] : []));
    return { ok: true, catalog: buildCatalog(ids.map((id) => ({ id, underlying: id, mode: null, window: null }))) };
  } catch {
    return unreachable(infoUrl);
  }
}

/** An API key: the vendor's own model list. */
export async function probeKey(vendor: Vendor, conn: AiConnection, fetch: Fetch, browser = false): Promise<ProbeResult> {
  const url = apiUrl(conn.baseUrl, "/models");
  const headers: Record<string, string> = vendor === "gpt"
    ? { authorization: `Bearer ${conn.key}` }
    : { "x-api-key": conn.key, "anthropic-version": ANTHROPIC_VERSION, ...(browser && { "anthropic-dangerous-direct-browser-access": "true" }) };
  try {
    const res = await getJson(fetch, vendor === "claude" ? `${url}?limit=1000` : url, headers);
    if (res.status !== 200) return failure(res.status, url, `${vendor === "gpt" ? "OpenAI" : "Anthropic"} rejected the key.`);
    return { ok: true, catalog: catalogFromModelList(res.json, vendor) };
  } catch {
    return unreachable(url);
  }
}
