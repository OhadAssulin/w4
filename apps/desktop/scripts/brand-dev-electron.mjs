#!/usr/bin/env node
// In development W4 runs inside node_modules' stock Electron.app, so macOS
// calls it "Electron" (the Dock's tooltip, the menu bar). This names that
// bundle "W4 Agentic Browser", as the packaged app is named: the Dock takes
// the bundle's folder name, the menu bar its CFBundleName. So it renames the
// folder (and Electron's path.txt, which `electron` launches from), sets the
// names in Info.plist, signs it again ad hoc (as it came) and tells macOS.
// Runs after install and before `pnpm dev`; does nothing when it's done
// already, or off macOS. The app's data folder doesn't move: it follows
// package.json's name, not the bundle's.
//   node scripts/brand-dev-electron.mjs
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export const APP_NAME = "W4 Agentic Browser";
const STOCK = "Electron.app";
const BRANDED = `${APP_NAME}.app`;
const LSREGISTER = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";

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

export function brandDevElectron() {
  const dir = electronDir();
  if (!dir) return false;
  const dist = join(dir, "dist");
  const pathTxt = join(dir, "path.txt");
  const stock = join(dist, STOCK);
  const branded = join(dist, BRANDED);
  const exe = `${BRANDED}/Contents/MacOS/Electron`;
  if (!existsSync(stock)) {
    // Done before (or Electron isn't downloaded yet).
    if (!existsSync(branded) || (named(join(branded, "Contents", "Info.plist")) && readFileSync(pathTxt, "utf8").trim() === exe)) return false;
  } else {
    // A fresh Electron (installed again): it replaces an older named copy.
    rmSync(branded, { recursive: true, force: true });
    renameSync(stock, branded);
  }
  const plist = join(branded, "Contents", "Info.plist");
  if (!named(plist)) {
    // Edit a copy and move it into place: the original is never written in place.
    const next = `${plist}.w4`;
    copyFileSync(plist, next);
    for (const key of ["CFBundleName", "CFBundleDisplayName"]) execFileSync("/usr/bin/plutil", ["-replace", key, "-string", APP_NAME, next]);
    renameSync(next, plist);
  }
  writeFileSync(pathTxt, exe);
  // Its seal covers Info.plist: sign it again, ad hoc as it came.
  execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", branded], { stdio: "ignore" });
  // Tell macOS the bundle's name changed (otherwise it keeps the old one cached).
  if (existsSync(LSREGISTER)) execFileSync(LSREGISTER, ["-f", branded]);
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    if (brandDevElectron()) console.log(`[w4] the development Electron is "${APP_NAME}" now`);
  } catch (err) {
    // Never fail an install over a name.
    console.warn(`[w4] couldn't name the development Electron: ${String(err?.message ?? err)}`);
  }
}
