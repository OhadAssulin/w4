#!/usr/bin/env node
// Drives the real iPhone app in the iOS Simulator: builds it in harness mode
// (VITE_W4_HARNESS_URL), installs it fresh, serves the steps, takes simulator
// screenshots on "shot:<name>" and prints every step's result.
//
//   node apps/mobile/scripts/ios-harness.mjs [steps.json]
//   W4_IOS_KEEP=1 node apps/mobile/scripts/ios-harness.mjs steps.json   (no rebuild or reinstall: same device)
//   W4_IOS_OUT=<dir>: where screenshots go (default .harness/ios)
//   W4_IOS_SIM=<udid>: which simulator (default: the first booted one)
//
// Without a steps file it runs the phone tour (lib/phone-harness.mjs). Needs the stack, API,
// gateway, the crew and EMAIL_SIGNIN=direct; the simulator reaches the Mac at localhost.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HARNESS_PORT, loadSteps, phoneTour, serveSteps, startTestSite } from "./lib/phone-harness.mjs";
import { fakeLlm } from "../../desktop/scripts/lib/fake-llm.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = process.env.W4_IOS_OUT ?? join(ROOT, ".harness/ios");
const BUNDLE = "ai.w4.app";
mkdirSync(OUT, { recursive: true });

const site = await startTestSite("iPhone");
const steps = loadSteps(process.argv[2], site.url, phoneTour(site.url, "ios"));

// W4_IOS_SIM=<udid>: a particular simulator (e.g. keep tests off the one you're using); else the first booted one.
const sim = process.env.W4_IOS_SIM || execFileSync("bash", ["-c", "xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1"]).toString().trim() || (() => { throw new Error("Boot a simulator first (open -a Simulator)"); })();
// W4_FAKE_LLM_LOG=<file>: App AI tests. A fake model answers under /llm (the app's harness build points every
// model API there); what reached it is written to the file at the end.
const llm = process.env.W4_FAKE_LLM_LOG ? fakeLlm({ prefix: "/llm" }) : null;
const harness = await serveSteps({
  steps,
  tag: "ios",
  routes: llm?.handle,
  shoot: (name) => execFileSync("xcrun", ["simctl", "io", sim, "screenshot", join(OUT, `${name}.png`)], { stdio: "ignore" }),
});

// W4_IOS_KEEP=1: the same install (same device, still signed in), just relaunched with new steps.
if (process.env.W4_IOS_KEEP) {
  console.log("[ios] relaunching the installed app…");
  spawn("xcrun", ["simctl", "terminate", sim, BUNDLE], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 1500));
} else {
  console.log("[ios] building the app in harness mode…");
  const env = { ...process.env, VITE_W4_HARNESS_URL: `http://localhost:${HARNESS_PORT}` };
  execFileSync("npx", ["vite", "build"], { cwd: ROOT, env, stdio: "ignore" });
  execFileSync("npx", ["cap", "copy", "ios"], { cwd: ROOT, stdio: "ignore" });
  execFileSync("xcodebuild", ["-workspace", "ios/App/App.xcworkspace", "-scheme", "App", "-sdk", "iphonesimulator", "-destination", `id=${sim}`, "-derivedDataPath", "/tmp/w4-ios-build", "build"], { cwd: ROOT, stdio: "ignore" });
  spawn("xcrun", ["simctl", "uninstall", sim, BUNDLE], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 1500));
  execFileSync("xcrun", ["simctl", "install", sim, "/tmp/w4-ios-build/Build/Products/Debug-iphonesimulator/App.app"]);
  // Calls' microphone and camera: a test can't tap the permission alert.
  // (Before the launch: a grant that lands later leaves the first call without a microphone.)
  for (const service of ["microphone", "camera"]) execFileSync("xcrun", ["simctl", "privacy", sim, "grant", service, BUNDLE], { stdio: "ignore" });
}
execFileSync("xcrun", ["simctl", "launch", sim, BUNDLE], { stdio: "ignore" });
console.log("[ios] launched; running steps…");

const failures = await harness.finished;
site.close();
if (llm) writeFileSync(process.env.W4_FAKE_LLM_LOG, JSON.stringify(llm.log));
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `IPHONE TOUR WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
