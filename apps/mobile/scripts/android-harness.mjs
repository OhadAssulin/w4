#!/usr/bin/env node
// Drives the real Android app on an emulator (or a phone over USB): builds it in
// harness mode (VITE_W4_HARNESS_URL), installs it fresh, serves the steps, takes
// screenshots on "shot:<name>" and prints every step's result. The same steps
// and step runner as the desktop and iPhone harnesses.
//
//   node apps/mobile/scripts/android-harness.mjs [steps.json]
//   W4_ANDROID_KEEP=1 …       no rebuild or reinstall: the same device, still signed in
//   W4_ANDROID_OUT=<dir>      where screenshots go (default .harness/android)
//   W4_ANDROID_SERIAL=<id>    which device (default: the first running; else an emulator is booted)
//   W4_ANDROID_AVD=<name>     which emulator to boot
//
// Without a steps file it runs the phone tour (lib/phone-harness.mjs). Needs the stack, API,
// gateway, the crew and EMAIL_SIGNIN=direct; the phone reaches the Mac through adb reverse.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildApk, device, hostAction, installFresh, launch, reverse, screenshot } from "./lib/android-device.mjs";
import { HARNESS_PORT, loadSteps, phoneTour, serveSteps, startTestSite } from "./lib/phone-harness.mjs";
import { fakeLlm } from "../../desktop/scripts/lib/fake-llm.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = process.env.W4_ANDROID_OUT ?? join(ROOT, ".harness/android");
mkdirSync(OUT, { recursive: true });
/** The W4 server (Caddy) and what its answers point at: Synapse, the API, the gateway, Final Art. */
const SERVER_PORTS = [8080, 8008, 8787, 8788, 4400];

const site = await startTestSite("Android");
const steps = loadSteps(process.argv[2], site.url, phoneTour(site.url, "android"));
const serial = await device();
// W4_FAKE_LLM_LOG=<file>: App AI tests (see ios-harness.mjs).
const llm = process.env.W4_FAKE_LLM_LOG ? fakeLlm({ prefix: "/llm" }) : null;
const harness = await serveSteps({ steps, tag: "android", shoot: (name) => screenshot(serial, join(OUT, `${name}.png`)), host: (action) => hostAction(serial, action), routes: llm?.handle });

// Test sites in a steps file ({SITE} or any http://localhost:<port>) are on the Mac too.
const sitePorts = [...JSON.stringify(steps).matchAll(/localhost:(\d+)/g)].map((m) => Number(m[1]));
reverse(serial, [...SERVER_PORTS, HARNESS_PORT, site.port, ...sitePorts]);

if (process.env.W4_ANDROID_KEEP) {
  console.log("[android] relaunching the installed app…");
} else {
  console.log("[android] building the app in harness mode…");
  const env = { ...process.env, VITE_W4_HARNESS_URL: `http://localhost:${HARNESS_PORT}` };
  execFileSync("npx", ["vite", "build"], { cwd: ROOT, env, stdio: "ignore" });
  execFileSync("npx", ["cap", "copy", "android"], { cwd: ROOT, stdio: "ignore" });
  installFresh(serial, buildApk(ROOT));
}
launch(serial);
console.log(`[android] launched on ${serial}; running steps…`);

const failures = await harness.finished;
if (llm) writeFileSync(process.env.W4_FAKE_LLM_LOG, JSON.stringify(llm.log));
site.close();
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `ANDROID TOUR WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
