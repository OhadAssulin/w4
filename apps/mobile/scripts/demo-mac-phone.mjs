#!/usr/bin/env node
// The README's Mac ⇄ phone demo, recorded: Maya on the Mac and Ben on the iPhone
// choose a castle hotel together in Noa's app, and what one does in it shows on
// the other's screen right away.
//  1. Ben asks Noa to compare three palace and castle hotels; Noa's shortlist
//     arrives with real photos (Wikimedia Commons) on both screens
//  2. Maya likes Palácio de Seteais on the Mac: Ben's phone shows her on it
//  3. Ben says it's over budget and likes Pousada Castelo de Óbidos on the phone:
//     Maya's Mac shows him on it; she says "Óbidos it is"
// Setup (not recorded): Ben signs up on the iPhone, Maya on the Mac and adds him
// by email, he accepts, she starts "Castle weekend" with him and Noa. Then both
// run at once, kept in step by gates (files), the Mac recording its window
// (W4_RECORD) and the simulator its screen; compose-mac-demo.py makes the video.
//   pnpm --filter @w4/desktop build && node apps/mobile/scripts/demo-mac-phone.mjs
// Needs the stack, the API, the crew (Noa), EMAIL_SIGNIN=direct and an iPhone
// simulator (W4_IOS_SIM: one whose runtime has the emoji font, e.g. iOS 18).
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";
import { electronEnv } from "../../desktop/scripts/electron-env.mjs";

const MOBILE = join(import.meta.dirname, "..");
const DESKTOP = join(MOBILE, "../desktop");
const OUT = join(MOBILE, ".harness/demo-mac");
const GATES = join(OUT, "gates");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(GATES, { recursive: true });
const SIM = process.env.W4_IOS_SIM || execFileSync("bash", ["-c", "xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1"]).toString().trim();
const s = Date.now().toString(36).slice(-5);
const maya = { name: "Maya Roth", handle: `maya_${s}`, email: `maya.${s}@example.com` };
const ben = { name: "Ben Okafor", handle: `ben_${s}`, email: `ben.${s}@example.com` };
const GROUP = "Castle weekend";
const ASK = "Palace please 👑 Noa, compare Palácio de Seteais in Sintra, Pousada Castelo de Óbidos and Bussaco Palace for us, with real photos, in a shortlist app.";

let t0 = Date.now();
const log = [];
function lineFrom(device, line) {
  const at = (Date.now() - t0) / 1000;
  console.log(`${at.toFixed(2).padStart(7)} [${device}] ${line.slice(0, 220)}`);
  log.push({ at, wall: Date.now(), device, line });
}
const failedLine = (line) => /→ (not found|timeout|failed|error)/.test(line);

/** The Mac: the real desktop app through `steps` (its user data kept between runs: one device). */
function mac(name, steps, { record = false } = {}) {
  const file = join(OUT, `mac-${name}.json`);
  writeFileSync(file, JSON.stringify(steps));
  const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: join(OUT, "mac-userdata"), W4_HARNESS_SCRIPT: file, W4_GATES: GATES, ...(record ? { W4_RECORD: join(OUT, "mac-frames") } : {}) };
  return new Promise((resolve) => {
    const child = spawn(join(DESKTOP, "node_modules/.bin/electron"), ["."], { cwd: DESKTOP, env, stdio: ["ignore", "pipe", "pipe"] });
    const failed = [];
    const onData = (d) => {
      for (const raw of d.toString().split("\n")) {
        if (!raw.includes("[harness]")) continue;
        const line = raw.replace(/^.*\[harness\] /, "");
        lineFrom("mac", line);
        if (failedLine(` ${line}`)) failed.push(line);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => resolve({ code, failed }));
  });
}

/** The iPhone (Simulator): the real app through `steps`; `keep`: the same install, still signed in. */
function iphone(name, steps, keep) {
  const file = join(OUT, `iphone-${name}.json`);
  writeFileSync(file, JSON.stringify(steps));
  const env = { ...process.env, W4_IOS_SIM: SIM, W4_IOS_OUT: OUT, W4_GATES: GATES, W4_HARNESS_PORT: "5199", ...(keep ? { W4_IOS_KEEP: "1" } : {}) };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, "ios-harness.mjs"), file], { env, stdio: ["ignore", "pipe", "pipe"] });
    const failed = [];
    const onData = (d) => {
      for (const raw of d.toString().split("\n")) {
        if (!raw.trim()) continue;
        const line = raw.replace(/^\[ios\] /, "");
        lineFrom("iphone", line);
        if (failedLine(` ${line}`)) failed.push(line);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => resolve({ code, failed }));
  });
}

async function setup(label, run) {
  console.log(`[demo] ${label}…`);
  const r = await run();
  if (r.code !== 0 || r.failed.length) {
    console.error(`[demo] ${label} failed:\n${r.failed.join("\n")}`);
    process.exit(1);
  }
}

// 1. Setup.
await setup("Ben signs up on the iPhone", () => iphone("setup", [...signUp(ben), "go:home", "sleep:1000", "state"], false));
await setup("Maya signs up on the Mac and adds Ben", () =>
  mac("setup", [...signUp(maya), "go:people", `type:Search people=${ben.email}`, "wait:Ben Okafor", "click:Add", "sleep:1500", "state"]),
);
await setup("Ben accepts", () => iphone("accept", ["phase:ready", "go:people", "wait:Requests (1)", "click:Accept", "sleep:2000", "state"], true));
await setup(`Maya starts "${GROUP}" with Ben and Noa`, () =>
  mac("group", [
    "phase:ready",
    "sleep:2000",
    // ⌘N on the Mac.
    "modal:new-conversation",
    "type:Search friends and agents=Ben",
    "dialog-click:Ben Okafor",
    "type:Search friends and agents=Noa",
    "dialog-click:Noa",
    `type:My next guitar=${GROUP}`,
    "dialog-click:Create conversation",
    "wait-view:room",
    "sleep:2000",
    "state",
  ]),
);

// 2. Both at once, recording. The iPhone ticks first (so its recorder keeps every second),
// then the recorder starts; when it says so, that's the steps' clock's zero, and both go.
const video = join(OUT, "iphone.mp4");
const gate = (name) => writeFileSync(join(GATES, name), String(Date.now()));
const opened = (name) => new Promise((resolve) => {
  const t = setInterval(() => {
    try {
      execFileSync("test", ["-e", join(GATES, name)]);
      clearInterval(t);
      resolve();
    } catch {
      // Not yet.
    }
  }, 200);
});
let iphoneStarted = 0;
function record() {
  return new Promise((resolve) => {
    const rec = spawn("xcrun", ["simctl", "io", SIM, "recordVideo", "--codec=h264", "--force", video], { stdio: ["ignore", "pipe", "pipe"] });
    const onData = (d) => {
      if (!iphoneStarted && /Recording started/.test(d.toString())) {
        iphoneStarted = Date.now();
        resolve(rec);
      }
    };
    rec.stdout.on("data", onData);
    rec.stderr.on("data", onData);
  });
}
const MSG = "type:Message everyone…=";
const mayaSteps = [
  "phase:ready",
  "gate-wait:rec",
  `room:${GROUP}`,
  "wait-view:room",
  "sleep:3000",
  "gate-open:mac-ready",
  `${MSG}Found us a weekend in May! Castle or palace? 🏰`,
  "key:Enter",
  "sent",
  "gate-wait:asked",
  // Noa's app opens in the side panel as it arrives.
  "wait-el:iframe[title]@180",
  "sleep:6000",
  "shot:m1-app",
  // Seteais is over budget: under "Outside your preferences", which opens as she scrolls to it.
  "app-show:Like@Seteais",
  "sleep:1500",
  "app-press:Like@Seteais",
  "sleep:2000",
  "gate-open:maya-liked",
  `${MSG}Seteais! Look at that palace 😍`,
  "key:Enter",
  "sent",
  "gate-wait:ben-liked",
  "sleep:5000",
  "shot:m2-ben-liked",
  `${MSG}Óbidos it is: a night inside a real castle 🏰`,
  "key:Enter",
  "sent",
  "sleep:6000",
  "shot:m3-done",
  "gate-open:done",
  "state",
];
const benSteps = [
  "tick:on",
  "phase:ready",
  "host:gate-open=ticking",
  "host:gate-wait=rec",
  `room:${GROUP}`,
  "wait-view:room",
  "host:gate-wait=mac-ready",
  "wait:Castle or palace?",
  "sleep:2000",
  `${MSG}${ASK}`,
  "key:Enter",
  "sent",
  "host:gate-open=asked",
  // On a phone the app takes the screen as it arrives.
  "wait-el:iframe[title]@180",
  "sleep:6000",
  "shot:b1-app",
  "host:gate-wait=maya-liked",
  "app-show:Like@Seteais",
  "sleep:5000",
  "shot:b2-maya-liked",
  "layout:chat",
  "wait:Look at that palace",
  "sleep:2500",
  `${MSG}Over budget though 😅 Óbidos? A real castle!`,
  "key:Enter",
  "sent",
  "sleep:1500",
  "layout:app",
  "sleep:2000",
  "app-press:Like@Óbidos",
  "sleep:2000",
  "host:gate-open=ben-liked",
  "sleep:3000",
  "layout:chat",
  "wait:Óbidos it is",
  "sleep:4000",
  "shot:b3-done",
  "host:gate-wait=done",
  "state",
];
const runs = Promise.all([mac("demo", mayaSteps, { record: true }), iphone("demo", benSteps, true)]);
await opened("ticking");
const rec = await record();
t0 = iphoneStarted;
// The timeline is the recorded part only (the setup's steps ran on another clock).
log.length = 0;
gate("rec");
const [macRun, iphoneRun] = await runs;
rec.kill("SIGINT");
await new Promise((r) => setTimeout(r, 3000));
writeFileSync(join(OUT, "timeline.json"), JSON.stringify({ t0, iphoneStarted, log, maya, ben }, null, 1));
const failed = [...macRun.failed, ...iphoneRun.failed];
console.log(failed.length ? `[demo] FAILED steps:\n${failed.join("\n")}` : `[demo] recorded: ${OUT}/mac-frames, iphone.mp4, timeline.json`);
process.exit(failed.length ? 1 : 0);
