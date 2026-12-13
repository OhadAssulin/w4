// The server's brand, read from its brand folder (W4_BRAND_DIR, default ~/.w4/brand):
//   brand.json         { name, fullName, tagline, accent, accentDark, logoUrl, logoDarkUrl, iconUrl }
//   logo.<svg|png|webp|jpg>, logo-dark.<…>, icon.<png|jpg>   (a file wins over its *Url)
// Everything is optional; with nothing there it's the W4 brand. Read again every few
// seconds, so edits show up without a restart. See docs/branding.md.
import { readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { DEFAULT_BRAND, HEX_COLOR_RE, type Branding } from "@w4/events";
import { checkSize, fetchAsset, mimeFor, type BrandAsset } from "./assets.js";

export type AssetName = "logo" | "logo-dark" | "icon";
export const ASSET_NAMES: readonly AssetName[] = ["logo", "logo-dark", "icon"];

export interface ResolvedBrand {
  /** What GET /branding returns (images inlined as data: URLs). */
  info: Branding;
  assets: Partial<Record<AssetName, BrandAsset>>;
}

export interface BrandSource {
  get(): Promise<ResolvedBrand>;
}

/** Icons become the macOS Dock icon (and the email's tile): raster only. */
const ICON_TYPES = new Set(["image/png", "image/jpeg"]);
const FOLDER_TTL_MS = 5_000;
const URL_FIELD: Record<AssetName, string> = { logo: "logoUrl", "logo-dark": "logoDarkUrl", icon: "iconUrl" };

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const color = (v: unknown) => (typeof v === "string" && HEX_COLOR_RE.test(v.trim()) ? v.trim().toLowerCase() : null);
const dataUrl = (a: BrandAsset | undefined) => (a ? `data:${a.type};base64,${a.data.toString("base64")}` : null);

async function readJson(dir: string, warn: (msg: string) => void): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(await readFile(join(dir, "brand.json"), "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    warn("brand.json isn't a JSON object; using the W4 brand");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") warn(`couldn't read brand.json (${(err as Error).message}); using the W4 brand`);
  }
  return {};
}

/** logo.svg, logo-dark.png, icon.png…: the first file named after the asset with a type it may be. */
async function readAssetFile(dir: string, files: string[], name: AssetName, warn: (msg: string) => void): Promise<BrandAsset | undefined> {
  for (const file of [...files].sort()) {
    const ext = extname(file);
    if (file.slice(0, -ext.length || undefined) !== name) continue;
    const type = mimeFor(ext);
    if (!type || (name === "icon" && !ICON_TYPES.has(type))) continue;
    return checkSize({ type, data: await readFile(join(dir, file)) }, file, warn);
  }
  return undefined;
}

function brandInfo(json: Record<string, unknown>, assets: ResolvedBrand["assets"]): Branding {
  const name = text(json.name, 40);
  const custom = name !== undefined && name !== DEFAULT_BRAND.name;
  const tagline = json.tagline === null ? null : (text(json.tagline, 120) ?? (custom ? null : DEFAULT_BRAND.tagline));
  return {
    name: name ?? DEFAULT_BRAND.name,
    fullName: text(json.fullName, 80) ?? (custom ? name : DEFAULT_BRAND.fullName),
    tagline,
    logo: dataUrl(assets.logo),
    logoDark: dataUrl(assets["logo-dark"]),
    icon: dataUrl(assets.icon),
    accent: color(json.accent),
    accentDark: color(json.accentDark),
  };
}

export function createBrandSource(dir: string, warn: (msg: string) => void = (m) => console.warn(`[brand] ${m}`)): BrandSource {
  let cached: { at: number; brand: Promise<ResolvedBrand> } | null = null;

  async function load(): Promise<ResolvedBrand> {
    const files = await readdir(dir).catch(() => [] as string[]);
    const json = files.includes("brand.json") ? await readJson(dir, warn) : {};
    const assets: ResolvedBrand["assets"] = {};
    for (const name of ASSET_NAMES) {
      const asset = (await readAssetFile(dir, files, name, warn).catch(() => undefined)) ?? (await fromUrl(json[URL_FIELD[name]], name));
      if (asset) assets[name] = asset;
    }
    return { info: brandInfo(json, assets), assets };
  }

  async function fromUrl(url: unknown, name: AssetName): Promise<BrandAsset | undefined> {
    if (typeof url !== "string" || !url.trim()) return undefined;
    const asset = await fetchAsset(url.trim(), warn);
    if (asset && name === "icon" && !ICON_TYPES.has(asset.type)) {
      warn(`iconUrl must be a PNG or JPEG (got ${asset.type}); ignoring it`);
      return undefined;
    }
    return asset;
  }

  return {
    get() {
      if (!cached || Date.now() - cached.at > FOLDER_TTL_MS) {
        const brand = load().catch((err: unknown) => {
          warn(`couldn't load the brand (${(err as Error).message}); using the W4 brand`);
          return { info: DEFAULT_BRAND, assets: {} };
        });
        cached = { at: Date.now(), brand };
      }
      return cached.brand;
    },
  };
}

/** A brand that never changes (tests, and anything that wants the W4 brand). */
export const fixedBrand = (info: Branding = DEFAULT_BRAND, assets: ResolvedBrand["assets"] = {}): BrandSource => ({
  get: async () => ({ info, assets }),
});
