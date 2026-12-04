// Photos, videos, files and voice messages, end to end in the real app
// (built, hidden window, Chromium's fake microphone):
//  - stages a photo, a short video and a PDF in the composer, adds a caption, sends
//  - opens the photo full-window, plays the video, saves nothing
//  - records a voice message, reviews it, sends it, plays it back
//  - checks the timeline in the classic and dark themes
//   pnpm --filter @w4/desktop build && node scripts/media-test.mjs
// Requires Synapse and the API (email sign-in without codes).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-media");
const USER_DATA = join(HARNESS, "userdata-media");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);

const me = `media.${stamp}@example.com`;
const steps = [
  ...SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).flatMap((s) => (s.startsWith("{EMAIL_SIGNIN") ? ["click:Continue"] : [s])),
  "room:Noa",
  "sleep:1500",
  "sample-media",
  "wait:3 items",
  "sleep:1500",
  "shot:70-tray",
  "type:Add a caption…=Golden hour from the roof 🌅",
  "sleep:300",
  "shot:71-tray-caption",
  "click:Send",
  "gone-el:[aria-label='Ready to send']",
  "wait-el:[data-event] img",
  "sleep:3500",
  "shot:72-sent-media",
  "media-counts",
  "click:Open Golden hour from the roof 🌅",
  "sleep:900",
  "shot:73-viewer",
  "key:Escape",
  "sleep:400",
  "click:Play sunset-timelapse.webm",
  "sleep:2000",
  "shot:74-video-playing",
  // Voice: record (fake mic), review, send, play back.
  "click:Record a voice message",
  "wait-el:[aria-label='Stop and review']",
  "sleep:3200",
  "shot:75-recording",
  "click:Stop and review",
  "wait-el:[aria-label='Seek in voice message']",
  "sleep:500",
  "shot:76-review",
  "click:Send voice message",
  "wait-el:[data-event] button[aria-label='Play voice message']",
  "sleep:2500",
  "click:Play voice message",
  "sleep:1300",
  "shot:77-voice-playing",
  "media-counts",
  "theme:classic",
  "sleep:1200",
  "shot:78-classic",
  "theme:dark",
  "sleep:1200",
  "shot:79-dark",
  "theme:new",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "media-test.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `media_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], {
    cwd: ROOT,
    env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script, W4_FAKE_MEDIA: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 400));
      if (/\[harness\].*(not found|timeout|no input|still there|failed)/i.test(line)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
console.log(`[media-test] screenshots in ${OUT}`);
console.log(failed ? "[media-test] FAILED" : "[media-test] PASS");
process.exit(failed ? 1 : 0);
