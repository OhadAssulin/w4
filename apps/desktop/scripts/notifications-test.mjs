// Desktop notifications, end to end in the real app (hidden window; the harness
// logs notifications instead of showing them):
//  - Noa answers while you're in Settings → a notification from Noa
//  - mute Noa → no notification; unmute from Settings → they're back
//  - "Sender only" previews hide the text
//   pnpm --filter @w4/desktop build && node scripts/notifications-test.mjs
// Requires Synapse, the API (email sign-in without codes) and the agent gateway.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-notify");
const USER_DATA = join(HARNESS, "userdata-notify");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `notify.${stamp}@example.com`;

const ask = (text) => ["room:Noa", "sleep:800", `type:Message Noa…=${text}`, "key:Enter", "sent", "go:settings=notifications", "wait:Notify me about"];
const steps = [
  ...SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).flatMap((s) => (s.startsWith("{EMAIL_SIGNIN") ? ["click:Continue"] : [s])),
  "room:Noa",
  "sleep:4000",
  "notify-reset",
  ...ask("Give me one fun fact about octopuses, one sentence."),
  "sleep:600",
  "shot:80-settings",
  "notified:1",
  // Muted: Noa's answer shouldn't notify.
  "context:Noa",
  "click:Mute notifications",
  "sleep:1500",
  ...ask("And one about owls, one sentence."),
  "quiet:25000",
  "shot:81-settings-muted",
  "click:Unmute",
  "sleep:1500",
  // Sender-only previews.
  "notify-prefs:{\"preview\":\"sender\"}",
  ...ask("And one about bees, one sentence."),
  "notified:2",
  "sleep:500",
  "shot:82-settings-sender-only",
  "theme:dark",
  "sleep:800",
  "shot:83-settings-dark",
  "theme:new",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "notifications-test.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `notify_${stamp.slice(-5)}`))));

const problems = [];
const notifications = [];
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 400));
      if (line.startsWith("[notify] ")) notifications.push(JSON.parse(line.slice(9)));
      if (/\[harness\].*(not found|timeout|no input|still there|failed|only \d+ notifications)/i.test(line)) problems.push(line);
      const quiet = line.match(/\[harness\] quiet:\d+ → sent (\d+)/);
      if (quiet && quiet[1] !== "1") problems.push(`muted conversation notified (${quiet[1]} sent)`);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) problems.push(`app exited with ${code}`);
    resolve();
  });
});

const fromScout = notifications.filter((n) => n.title === "Noa");
if (!fromScout.some((n) => n.body && n.body !== "New message" && n.replyable)) problems.push("no full notification from Noa");
if (!fromScout.some((n) => n.body === "New message")) problems.push("sender-only preview still showed the text");
console.log(`[notifications-test] notifications: ${JSON.stringify(notifications)}`);
console.log(`[notifications-test] screenshots in ${OUT}`);
console.log(problems.length ? `[notifications-test] FAILED\n${problems.join("\n")}` : "[notifications-test] PASS");
process.exit(problems.length ? 1 : 0);
