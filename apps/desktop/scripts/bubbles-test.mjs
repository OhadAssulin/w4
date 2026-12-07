// Chat bubbles like WhatsApp's, in the real app (a conversation with Noa, full width):
//  1. yours on the right, at the column's side, in a solid colour with light text;
//     Noa's on the left, at the other side, light; clearly different
//  2. each bubble's time inside it, bottom-right ("13:46"); the day as a pill ("Today")
//  (Names in a group, each in their own colour: group-with-agent.mjs shows them.)
//   pnpm --filter @w4/desktop build && node scripts/bubbles-test.mjs
// Requires Synapse, the API and the crew (Noa answers).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "./electron-env.mjs";
import { SIGNIN_STEPS } from "./harness-steps.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-bubbles");
const USER_DATA = join(HARNESS, "userdata-bubbles");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `bubbles.${stamp}@example.com`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const say = (text) => ["type:Message Noa…=" + text, "key:Enter", "sent"];
const steps = [
  ...onboarding,
  "room:Noa",
  "wait:Hi, I'm Noa",
  ...say("Hi Noa!"),
  ...say("What's a good way to keep a sourdough starter alive while I'm away for two weeks? I'd rather not ask a neighbour to feed it."),
  // Noa answers: a second bubble of hers.
  "wait-count:[data-bubble='theirs']=2",
  "sleep:1500",
  "shot:01-conversation",
  "box:[role='log']",
  "box:[data-bubble='own']",
  "box:[data-bubble='theirs']",
  "box:[data-bubble] [data-msg-time]",
  "wait-el:[role='separator'][aria-label='Today']",
  // The Dark theme: the same, its own colours.
  "theme:dark",
  "sleep:800",
  "shot:02-dark",
  "box:[data-bubble='own'] p",
  "theme:new",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "bubbles.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `bub_${stamp.slice(-5)}`))));

let failed = false;
const boxes = {};
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 400));
      if (!line.includes("[harness]")) continue;
      const result = line.split(" → ")[1] ?? "";
      if (/^(not found|timeout|no input|still there|failed|unknown)/i.test(result)) failed = true;
      const box = line.match(/\[harness\] box:(.+?) → (\[.*\]) \(\d+ ms\)/);
      if (box) boxes[box[1]] = JSON.parse(box[2]);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});

const check = (ok, what) => {
  console.log(`[bubbles] ${ok ? "ok" : "FAIL"}: ${what}`);
  if (!ok) failed = true;
};
const [log] = boxes["[role='log']"] ?? [];
const own = boxes["[data-bubble='own']"] ?? [];
const theirs = boxes["[data-bubble='theirs']"] ?? [];
const times = boxes["[data-bubble] [data-msg-time]"] ?? [];
if (!log || !own.length || !theirs.length) check(false, "found the column and both kinds of bubbles");
else {
  // Near the sides: the column's padding (20 px) and the scrollbar, no more.
  check(own.every((b) => log.right - b.right <= 32), `yours reach the right side (${own.map((b) => log.right - b.right).join(", ")} px from it)`);
  check(theirs.every((b) => b.left - log.left <= 32), `Noa's reach the left side (${theirs.map((b) => b.left - log.left).join(", ")} px from it)`);
  check(own[0].bg !== theirs[0].bg && own[0].color !== theirs[0].color, `different colours (yours ${own[0].bg} on ${own[0].color}, Noa's ${theirs[0].bg})`);
  check(times.length === own.length + theirs.length, `a time in every bubble (${times.length} of ${own.length + theirs.length})`);
  const inside = (t) => [...own, ...theirs].some((b) => t.left >= b.left && t.right <= b.right && t.top >= b.top && t.bottom <= b.bottom && b.bottom - t.bottom <= 12 && b.right - t.right <= 16);
  check(times.every(inside), "each time inside its bubble, bottom-right");
}
// Dark: your text still light on your bubble.
const dark = boxes["[data-bubble='own'] p"]?.[0];
check(Boolean(dark) && /rgb\(2[0-9]{2}, 2[0-9]{2}, 2[0-9]{2}\)/.test(dark.color), `Dark: your text light (${dark?.color})`);
console.log(`[bubbles] screenshots in ${OUT}`);
console.log(failed ? "[bubbles] FAILED" : "[bubbles] PASS");
process.exit(failed ? 1 : 0);
