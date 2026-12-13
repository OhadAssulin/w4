#!/usr/bin/env node
// In development W4 runs inside node_modules' stock Electron.app, so macOS
// calls it "Electron" (the Dock's tooltip, the menu bar) and shows Electron's
// icon in Finder. This names that bundle "W4 Agentic Browser", as the packaged
// app is named: the Dock takes the bundle's folder name, the menu bar its
// CFBundleName. So it renames the folder (and Electron's path.txt, which
// `electron` launches from), sets the names in Info.plist, and gives it the
// app icon: the brand's (icon.png in the brand folder, docs/branding.md) or
// W4's (build/icon.icns). Then it signs it again ad hoc (as it came) and tells
// macOS. Runs after install and before `pnpm dev` / `pnpm preview`; does
// nothing when it's done already, or off macOS. The app's data folder doesn't
// move: it follows package.json's name, not the bundle's.
//   node scripts/brand-dev-electron.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export const APP_NAME = "W4 Agentic Browser";
const STOCK = "Electron.app";
const BRANDED = `${APP_NAME}.app`;
const LSREGISTER = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
const DESKTOP = join(import.meta.dirname, "..");
const W4_ICNS = join(DESKTOP, "build", "icon.icns");

/** node_modules' electron package, or null (not macOS, or not installed). */
function electronDir() {
  if (process.platform !== "darwin") return null;
  try {
    return dirname(createRequire(import.meta.url).resolve("electron/package.json"));
  } catch {
    return null;
  }
}

const read = (plist, key) => {
  try {
    return execFileSync("/usr/libexec/PlistBuddy", ["-c", `Print :${key}`, plist], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
};

const named = (plist) => read(plist, "CFBundleName") === APP_NAME && read(plist, "CFBundleDisplayName") === APP_NAME;

/** The brand folder the API reads: W4_BRAND_DIR (the environment, then chatush/.env), else ~/.w4/brand. */
export function brandDir() {
  if (process.env.W4_BRAND_DIR) return process.env.W4_BRAND_DIR;
  try {
    const line = readFileSync(join(DESKTOP, "..", "..", ".env"), "utf8").split("\n").find((l) => l.startsWith("W4_BRAND_DIR="));
    const value = line?.slice("W4_BRAND_DIR=".length).trim().replace(/^["']|["']$/g, "");
    if (value) return value;
  } catch {
    // No .env: the default.
  }
  return join(homedir(), ".w4", "brand");
}

/** The brand's icon (a square PNG/JPEG), or null for W4's. */
function brandIcon() {
  const dir = brandDir();
  return ["icon.png", "icon.jpg", "icon.jpeg"].map((f) => join(dir, f)).find((p) => existsSync(p)) ?? null;
}

/** An .icns from a square image (sips + iconutil), in a temporary folder. */
function icnsFrom(image) {
  const tmp = mkdtempSync(join(tmpdir(), "w4-icon-"));
  const set = join(tmp, "icon.iconset");
  execFileSync("/bin/mkdir", [set]);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const [scale, px] of [["", size], ["@2x", size * 2]]) {
      const out = join(set, `icon_${size}x${size}${scale}.png`);
      execFileSync("/usr/bin/sips", ["-s", "format", "png", "-z", String(px), String(px), image, "--out", out], { stdio: "ignore" });
    }
  }
  const icns = join(tmp, "icon.icns");
  execFileSync("/usr/bin/iconutil", ["-c", "icns", set, "-o", icns]);
  return { icns, cleanup: () => rmSync(tmp, { recursive: true, force: true }) };
}

/** Puts the app icon in the bundle (only when it changed: a marker next to path.txt says which one it has). */
function setIcon(bundle, marker) {
  const source = brandIcon() ?? W4_ICNS;
  if (!existsSync(source)) return false;
  const digest = createHash("sha256").update(readFileSync(source)).digest("hex");
  const target = join(bundle, "Contents", "Resources", "electron.icns");
  if (existsSync(marker) && readFileSync(marker, "utf8").trim() === digest && existsSync(target)) return false;
  const made = source.endsWith(".icns") ? { icns: source, cleanup: () => {} } : icnsFrom(source);
  try {
    copyFileSync(made.icns, target);
  } finally {
    made.cleanup();
  }
  writeFileSync(marker, digest);
  return true;
}

/** The stock bundle under its new name, or null when Electron isn't downloaded yet. */
function bundleIn(dist) {
  const stock = join(dist, STOCK);
  const branded = join(dist, BRANDED);
  if (existsSync(stock)) {
    // A fresh Electron (installed again): it replaces an older named copy.
    rmSync(branded, { recursive: true, force: true });
    renameSync(stock, branded);
  }
  return existsSync(branded) ? branded : null;
}

/** `dir`: node_modules' electron package (tests pass a copy). */
export function brandDevElectron(dir = electronDir()) {
  if (!dir) return false;
  const pathTxt = join(dir, "path.txt");
  const branded = bundleIn(join(dir, "dist"));
  if (!branded) return false;
  const exe = `${BRANDED}/Contents/MacOS/Electron`;
  const plist = join(branded, "Contents", "Info.plist");
  let changed = false;
  if (!named(plist)) {
    // Edit a copy and move it into place: the original is never written in place.
    const next = `${plist}.w4`;
    copyFileSync(plist, next);
    for (const key of ["CFBundleName", "CFBundleDisplayName"]) execFileSync("/usr/bin/plutil", ["-replace", key, "-string", APP_NAME, next]);
    renameSync(next, plist);
    changed = true;
  }
  if (setIcon(branded, join(dir, "w4-icon.txt"))) changed = true;
  if (!existsSync(pathTxt) || readFileSync(pathTxt, "utf8").trim() !== exe) {
    writeFileSync(pathTxt, exe);
    changed = true;
  }
  if (!changed) return false;
  // Its seal covers Info.plist and Resources: sign it again, ad hoc as it came.
  execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", branded], { stdio: "ignore" });
  // Tell macOS the bundle changed (otherwise Finder and the Dock keep the old name and icon cached).
  execFileSync("/usr/bin/touch", [branded]);
  if (existsSync(LSREGISTER)) execFileSync(LSREGISTER, ["-f", branded]);
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    if (brandDevElectron()) console.log(`[w4] the development Electron is "${APP_NAME}" now, with ${brandIcon() ? "the brand's" : "W4's"} icon`);
  } catch (err) {
    // Never fail an install over a name or an icon.
    console.warn(`[w4] couldn't brand the development Electron: ${String(err?.message ?? err)}`);
  }
}
