// Settings → Conversations, in the real app:
//  1. auto-delete is on at 30 days, its clock started by the first live sync (nothing goes before then)
//  2. "Pin new conversations": what you start goes straight into Pinned (off: into Recent)
//  3. 7 days instead: auto-delete as if 3 days from now deletes nothing (the clock is young); as if
//     8 days from now it deletes the quiet one outside Pinned, and keeps the pinned one and Noa
//  4. turned off and on again, its clock starts over
//   pnpm --filter @w4/desktop build && node scripts/conversations-test.mjs
// Requires Synapse, the API and the crew (Noa, at sign-up).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-conversations");
const USER_DATA = join(HARNESS, "userdata-conversations");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `convs.${stamp}@example.com`;
const started = Date.now();

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  // 1. On by default, counting from now.
  "wait-conv-clock",
  "conv-prefs",
  "go:settings=conversations",
  "wait:after 30 days without activity",
  "wait:Nothing is deleted before",
  "sleep:400",
  "shot:01-settings",
  // 2. Pinned from the start, or not.
  "click:Pin new conversations",
  "wait-conv:autoPin=true",
  "new-room:Pinned at birth",
  "wait-pinned:Noa+Pinned at birth",
  "click:Pin new conversations",
  "wait-conv:autoPin=false",
  "new-room:Loose one",
  "wait-pinned:Noa+Pinned at birth",
  "recent-order",
  // 3. A week instead.
  "type:Days without activity=7",
  "key:Enter",
  "wait-conv:deleteAfterDays=7",
  "wait:after 7 days without activity",
  "auto-delete-in:3",
  "auto-delete-in:8",
  "wait-no-room:Loose one",
  "wait:Deleted 1 conversation not active in 7 days",
  "sleep:300",
  "shot:02-deleted",
  "state",
  // 4. Off, then on again: the clock starts over.
  "click:Delete quiet conversations",
  "wait-conv:autoDelete=false",
  "sleep:1500",
  "click:Delete quiet conversations",
  "wait-conv:autoDelete=true",
  "conv-prefs",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "conversations.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `convs_${stamp.slice(-5)}`))));

let failed = false;
/** Each step's results, in order. */
const results = new Map();
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*→ (not found|timeout|no input|still there|failed|unknown)/i.test(line)) failed = true;
      const m = /\[harness\] (.+?) → (.*) \(\d+ ms\)$/.exec(line);
      if (m) results.set(m[1], [...(results.get(m[1]) ?? []), m[2]]);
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
  console.log(`[conversations] ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};
const [first, again] = (results.get("conv-prefs") ?? []).map((r) => JSON.parse(r));
check(first?.autoDelete === true && first.deleteAfterDays === 30 && first.autoPin === false, `on by default at 30 days, not pinning (${JSON.stringify(first)})`);
check(first?.deleteSince >= started && first.deleteSince <= Date.now(), "its clock started at the first sync");
check(!(results.get("recent-order")?.[0] ?? "").includes("Pinned at birth") && (results.get("recent-order")?.[0] ?? "").includes("Loose one"), `with it off, a new one goes to Recent (${results.get("recent-order")})`);
check(results.get("auto-delete-in:3")?.[0] === "ok (none)", `nothing goes while its clock is young (${results.get("auto-delete-in:3")})`);
check(results.get("auto-delete-in:8")?.[0] === "ok (Loose one)", `the quiet one outside Pinned goes (${results.get("auto-delete-in:8")})`);
// The last state: sign-in has one of its own (only Noa, then).
const rooms = JSON.parse(results.get("state")?.at(-1) ?? "{}").rooms ?? [];
check(rooms.includes("Pinned at birth") && rooms.includes("Noa") && !rooms.includes("Loose one"), `pinned ones and Noa stay (${rooms.join(", ")})`);
check(again?.autoDelete === true && again.deleteSince > first?.deleteSince, "turned off and on, its clock starts over");
console.log(`[conversations] screenshots in ${OUT}`);
console.log(failed ? "[conversations] FAILED" : "[conversations] PASS");
process.exit(failed ? 1 : 0);
