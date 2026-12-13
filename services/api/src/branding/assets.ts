// Brand images: which types are allowed, and fetching the ones given as URLs.
// Clients get every image inlined (their CSP allows only data: images, and it
// works offline), so a URL logo is fetched here once and kept for an hour.

export interface BrandAsset {
  type: string;
  data: Buffer;
}

/** Inlined into GET /branding, so keep them small. */
export const MAX_ASSET_BYTES = 512 * 1024;
const URL_TTL_MS = 60 * 60_000;
const FAILED_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 5_000;

const TYPES: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};
const ALLOWED = new Set(Object.values(TYPES));

export const mimeFor = (ext: string): string | null => TYPES[ext.toLowerCase()] ?? null;

/** The file is too big to inline: say so and skip it. */
export function checkSize(asset: BrandAsset, what: string, warn: (msg: string) => void): BrandAsset | undefined {
  if (asset.data.length <= MAX_ASSET_BYTES) return asset;
  warn(`${what} is ${Math.round(asset.data.length / 1024)} KB; the limit is ${MAX_ASSET_BYTES / 1024} KB, so it's ignored`);
  return undefined;
}

const remote = new Map<string, { at: number; ttl: number; asset: BrandAsset | undefined }>();

async function download(url: string, warn: (msg: string) => void): Promise<BrandAsset | undefined> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    warn(`${url} isn't a URL; ignoring it`);
    return undefined;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    warn(`${url} must be http(s); ignoring it`);
    return undefined;
  }
  try {
    const res = await fetch(parsed, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() || mimeFor(parsed.pathname.match(/\.\w+$/)?.[0] ?? "");
    if (!type || !ALLOWED.has(type)) throw new Error(`unsupported type ${type || "(none)"}`);
    const data = Buffer.from(await res.arrayBuffer());
    return checkSize({ type, data }, url, warn);
  } catch (err) {
    warn(`couldn't fetch ${url} (${(err as Error).message}); ignoring it`);
    return undefined;
  }
}

export async function fetchAsset(url: string, warn: (msg: string) => void): Promise<BrandAsset | undefined> {
  const hit = remote.get(url);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.asset;
  const asset = await download(url, warn);
  remote.set(url, { at: Date.now(), ttl: asset ? URL_TTL_MS : FAILED_TTL_MS, asset });
  return asset;
}
