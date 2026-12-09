#!/usr/bin/env node
// The README's phone demo, recorded: Maya on the iPhone and Ben on Android.
//  1. Maya finds Ben by his email and adds him; he accepts on his phone.
//  2. She starts "Lisbon weekend" with Ben and Noa (her agent); he joins.
//  3. They talk (end-to-end encrypted, iPhone ⇄ Android); Ben asks Noa for castle hotels.
//  4. Noa answers with a shortlist app, real photos in it: the same app, live, on both phones.
//  5. Maya reacts to Ben's message; he sees it.
// Setup (not recorded): each app is built and installed fresh, one after the other
// (each with its own harness port), and its person signs up. Then both relaunch
// together, both screens record (simctl / adb screenrecord), and every step is
// logged with its time, so compose-demo.py can cut, speed up and caption the video.
//   node apps/mobile/scripts/demo-phones.mjs
// Needs the stack, the API, the crew (Noa), EMAIL_SIGNIN=direct, an iPhone simulator
// (W4_IOS_SIM: one whose runtime has the emoji font, e.g. iOS 18) and the Android emulator.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/demo");
const GATES = join(OUT, "gates");
rmSync(GATES, { recursive: true, force: true });
mkdirSync(GATES, { recursive: true });
const ADB = join(process.env.ANDROID_HOME ?? join(process.env.HOME, "Library/Android/sdk"), "platform-tools/adb");
const SIM = process.env.W4_IOS_SIM || execFileSync("bash", ["-c", "xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1"]).toString().trim();
const s = Date.now().toString(36).slice(-5);
const maya = { name: "Maya Roth", handle: `maya_${s}`, email: `maya.${s}@example.com` };
const ben = { name: "Ben Okafor", handle: `ben_${s}`, email: `ben.${s}@example.com` };
const GROUP = "Lisbon weekend";
const MAYA_SAYS = "Lisbon in May? 🇵🇹 Flights are cheap on the 16th.";
const BEN_SAYS = "I'm in! Noa, find us 3 beautiful castle or palace hotels near Lisbon, under €300 a night. With real photos, in a shortlist app.";

const PHONES = {
  iphone: { script: "ios-harness.mjs", port: 5199, env: { W4_IOS_SIM: SIM, W4_IOS_OUT: OUT }, keep: "W4_IOS_KEEP" },
  android: { script: "android-harness.mjs", port: 5198, env: { W4_ANDROID_OUT: OUT }, keep: "W4_ANDROID_KEEP" },
};

let t0 = Date.now();
const log = [];
/** Runs one phone's harness through `steps`; every step it reports is logged with the time since recording started. */
function run(kind, name, steps, keep) {
  const p = PHONES[kind];
  const file = join(OUT, `${kind}-${name}.json`);
  writeFileSync(file, JSON.stringify(steps));
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, p.script), file], {
      env: { ...process.env, ...p.env, W4_GATES: GATES, W4_HARNESS_PORT: String(p.port), ...(keep ? { [p.keep]: "1" } : {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const failed = [];
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!line.trim()) continue;
        const at = ((Date.now() - t0) / 1000).toFixed(2);
        console.log(`${at.padStart(7)} [${kind}] ${line.replace(/^\[(ios|android)\] /, "").slice(0, 220)}`);
        log.push({ at: Number(at), phone: kind, line });
        if (/→ (not found|timeout|failed|error)/.test(line)) failed.push(line);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => resolve({ code, failed }));
  });
}

// 1. Setup: build, install, sign up (one phone at a time: both build into the same dist).
for (const [kind, who] of [["android", ben], ["iphone", maya]]) {
  console.log(`[demo] setting up ${kind} (${who.name})…`);
  const r = await run(kind, "setup", [...signUp(who), "go:home", "sleep:1500", "state"], false);
  if (r.code !== 0) {
    console.error(`[demo] ${kind} setup failed:\n${r.failed.join("\n")}`);
    process.exit(1);
  }
}

// 2. Record both screens. Both phones tick first (the recorders then keep every second);
// once both are up the recorders start, and the iPhone's "Recording started" is zero.
const iphoneVideo = join(OUT, "iphone.mp4");
const opened = (name) => new Promise((resolve) => {
  const t = setInterval(() => existsSync(join(GATES, name)) && (clearInterval(t), resolve()), 200);
});
let iphoneStarted = 0;
let androidStarted = 0;
async function record() {
  androidStarted = Date.now();
  const android = spawn(ADB, ["shell", "screenrecord", "--time-limit", "0", "--bit-rate", "12000000", "/sdcard/w4-demo.mp4"], { stdio: "ignore" });
  const iphone = await new Promise((resolve) => {
    const r = spawn("xcrun", ["simctl", "io", SIM, "recordVideo", "--codec=h264", "--force", iphoneVideo], { stdio: ["ignore", "pipe", "pipe"] });
    const onData = (d) => !iphoneStarted && /Recording started/.test(d.toString()) && ((iphoneStarted = Date.now()), resolve(r));
    r.stdout.on("data", onData);
    r.stderr.on("data", onData);
  });
  return { iphone, android };
}
const READY = ["tick:on", "phase:ready"];
const mayaSteps = [
  ...READY,
  "host:gate-open=iphone-ready",
  "host:gate-wait=rec",
  "go:home",
  "sleep:3000",
  "shot:m01-home",
  // 1. Ben, by email.
  "go:people",
  "sleep:1500",
  `type:Search people=${ben.email}`,
  "wait:Ben Okafor",
  "sleep:2000",
  "shot:m02-finds-ben",
  "click:Add",
  "sleep:2500",
  "wait:1 friend",
  "sleep:2500",
  "shot:m03-friends",
  // 2. The conversation, with Ben and Noa.
  "go:home",
  "sleep:1200",
  "click-el:[aria-label='New conversation']",
  "sleep:1000",
  "type:Search friends and agents=Ben",
  "dialog-click:Ben Okafor",
  "type:Search friends and agents=Noa",
  "dialog-click:Noa",
  "type:My next guitar=" + GROUP,
  "sleep:1500",
  "shot:m04-new-conversation",
  "dialog-click:Create conversation",
  "wait-view:room",
  "sleep:2500",
  // 3. Talking.
  `type:Message everyone…=${MAYA_SAYS}`,
  "sleep:800",
  "key:Enter",
  "sent",
  "wait:I'm in!",
  "sleep:2500",
  "shot:m06-sees-ben",
  // 4. Noa's app, over the chat as it arrives on a phone; then the chat on its own.
  "wait-el:iframe[title]@180",
  "sleep:6000",
  "shot:m07-app",
  "layout:chat",
  "sleep:2500",
  // 5. A reaction to Ben's message.
  "msg-press:I'm in!",
  "sleep:1200",
  "click-el:[role='toolbar'] [aria-label='React ❤️']",
  "sleep:3000",
  "shot:m08-reacted",
  "sleep:6000",
  "state",
];
const benSteps = [
  ...READY,
  "host:gate-open=android-ready",
  "host:gate-wait=rec",
  "go:home",
  "sleep:3000",
  // 1. Maya's request.
  "go:people",
  "wait:Requests (1)",
  "sleep:2500",
  "shot:b02-request",
  "click:Accept",
  "sleep:3000",
  "shot:b03-accepted",
  // 2. Her invitation.
  "go:home",
  `wait:${GROUP}`,
  "sleep:2000",
  `room:${GROUP}`,
  "sleep:1500",
  // A friend's invitation is joined by itself.
  "shot:b05-invited",
  // 3. Talking: Ben asks Noa.
  "wait:Lisbon in May?",
  "sleep:2500",
  `type:Message everyone…=${BEN_SAYS}`,
  "sleep:800",
  "key:Enter",
  "sent",
  "wait-el:[data-activity]",
  "sleep:2000",
  "shot:b06-noa-working",
  // 4. Noa's app.
  "wait-el:iframe[title]@180",
  "sleep:6000",
  "shot:b07-app",
  "layout:chat",
  "sleep:2500",
  // 5. Maya's reaction arrives.
  "wait-el:[aria-label$='See who reacted']",
  "sleep:3000",
  "shot:b08-sees-reaction",
  "sleep:4000",
  "state",
];
const runs = Promise.all([run("iphone", "demo", mayaSteps, true), run("android", "demo", benSteps, true)]);
await Promise.all([opened("iphone-ready"), opened("android-ready")]);
const rec = await record();
t0 = iphoneStarted;
// The timeline is the recorded part only (before this, the phones were starting up).
log.length = 0;
writeFileSync(join(GATES, "rec"), String(Date.now()));
const [iphoneRun, androidRun] = await runs;

// 3. Stop recording, fetch Android's video.
rec.iphone.kill("SIGINT");
execFileSync(ADB, ["shell", "pkill", "-INT", "screenrecord"]);
await new Promise((r) => setTimeout(r, 4000));
execFileSync(ADB, ["pull", "/sdcard/w4-demo.mp4", join(OUT, "android.mp4")], { stdio: "ignore" });
writeFileSync(join(OUT, "timeline.json"), JSON.stringify({ t0, iphoneStarted, androidStarted, log, maya, ben }, null, 1));
const failed = [...iphoneRun.failed, ...androidRun.failed];
console.log(failed.length ? `[demo] FAILED steps:\n${failed.join("\n")}` : `[demo] recorded: ${OUT}/iphone.mp4, android.mp4, timeline.json`);
process.exit(failed.length ? 1 : 0);
