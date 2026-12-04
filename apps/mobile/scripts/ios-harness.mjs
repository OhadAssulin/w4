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
// Without a steps file it runs the iPhone tour below. Needs the stack, API,
// gateway, the crew (agents/crew) and EMAIL_SIGNIN=direct; the simulator reaches the Mac at localhost.
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = process.env.W4_IOS_OUT ?? join(ROOT, ".harness/ios");
const PORT = 5199;
const BUNDLE = "ai.w4.app";
mkdirSync(OUT, { recursive: true });

// A tiny website for the Old Web steps.
const site = createServer((_q, r) => r.writeHead(200, { "content-type": "text/html" }).end("<title>W4 Test Site</title><meta name=viewport content='width=device-width'><body style='font:18px system-ui;padding:24px'><h1>W4 Test Site</h1><p>Opened inside W4 on iPhone.</p>"));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;

const s = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${s}`, email: `ava.ios.${s}@example.com` };
const tour = [
  ...signUp(me),
  "shot:1-list",
  "room:Noa",
  "sleep:800",
  "type:Message Noa…=Find me 3 running shoes under $150. Put them in a shortlist app.",
  "key:Enter",
  "sent",
  "wait-el:[data-activity]",
  "shot:2-noa-working",
  "activity-log:90000",
  // On a phone the app opens full screen as soon as it arrives.
  "wait-el:iframe[title]",
  "sleep:3000",
  "shot:3-app-full-screen",
  "layout:chat",
  "sleep:800",
  "shot:4-chat-with-app-card",
  "js:[...document.querySelectorAll('img')].map((i) => i.src.slice(0, 70) + ' ' + i.naturalWidth + 'px').join(' | ')",
  "go:home",
  "sleep:500",
  "click:Search, ask, open",
  "sleep:400",
  "type:Open a person, agent, conversation or website=Sco",
  "sleep:500",
  "completion",
  "shot:5-open-box",
  "key:Escape",
  `open-url:${SITE}`,
  "wait:W4 Test Site",
  "sleep:2500",
  "shot:6-website",
  "go:home",
  "sleep:600",
  "shot:7-list-with-site",
  "go:settings=calls",
  "sleep:1500",
  "shot:8-settings-calls",
  "state",
];
// A steps file can say {SITE} for the test website.
const steps = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8").replaceAll("{SITE}", SITE)) : tour;

// W4_IOS_SIM=<udid>: a particular simulator (e.g. keep tests off the one you're using); else the first booted one.
const sim = process.env.W4_IOS_SIM || execFileSync("bash", ["-c", "xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1"]).toString().trim() || (() => { throw new Error("Boot a simulator first (open -a Simulator)"); })();
let done;
const finished = new Promise((r) => (done = r));
const failures = [];
const harness = createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const data = body ? JSON.parse(body) : {};
    if (req.url === "/steps") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(steps));
    if (req.url === "/shot") {
      execFileSync("xcrun", ["simctl", "io", sim, "screenshot", join(OUT, `${data.name}.png`)], { stdio: "ignore" });
      return res.writeHead(200).end("ok");
    }
    if (req.url === "/result") {
      const line = `[ios] ${data.step.slice(0, 120)} → ${String(data.result).slice(0, 300)} (${data.ms} ms)`;
      console.log(line);
      if (/→ (not found|no input|timeout|no room|phase is|error:|FAIL|unknown step|still there)/.test(line)) failures.push(line);
      return res.writeHead(200).end("ok");
    }
    if (req.url === "/done") {
      res.writeHead(200).end("ok");
      return done();
    }
    res.writeHead(404).end();
  });
});
await new Promise((r) => harness.listen(PORT, "127.0.0.1", r));

// W4_IOS_KEEP=1: the same install (same device, still signed in), just relaunched with new steps.
if (process.env.W4_IOS_KEEP) {
  console.log("[ios] relaunching the installed app…");
  spawn("xcrun", ["simctl", "terminate", sim, BUNDLE], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 1500));
} else {
  console.log("[ios] building the app in harness mode…");
  const env = { ...process.env, VITE_W4_HARNESS_URL: `http://localhost:${PORT}` };
  execFileSync("npx", ["vite", "build"], { cwd: ROOT, env, stdio: "ignore" });
  execFileSync("npx", ["cap", "copy", "ios"], { cwd: ROOT, stdio: "ignore" });
  execFileSync("xcodebuild", ["-workspace", "ios/App/App.xcworkspace", "-scheme", "App", "-sdk", "iphonesimulator", "-destination", `id=${sim}`, "-derivedDataPath", "/tmp/w4-ios-build", "build"], { cwd: ROOT, stdio: "ignore" });
  spawn("xcrun", ["simctl", "uninstall", sim, BUNDLE], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 1500));
  execFileSync("xcrun", ["simctl", "install", sim, "/tmp/w4-ios-build/Build/Products/Debug-iphonesimulator/App.app"]);
}
execFileSync("xcrun", ["simctl", "launch", sim, BUNDLE], { stdio: "ignore" });
console.log("[ios] launched; running steps…");

const timeout = setTimeout(() => {
  failures.push("timed out");
  done();
}, 15 * 60_000);
await finished;
clearTimeout(timeout);
harness.close();
site.close();
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `IPHONE TOUR WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
