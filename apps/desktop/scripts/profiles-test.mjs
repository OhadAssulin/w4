// Sidebar width, the icon-only Agent Store and Arc-style profiles, in the real app:
//  1. the sidebar's edge drags (and the width sticks); the Agent Store is an icon
//  2. a new profile ("Side project") tints the sidebar and starts empty
//  3. a conversation started there stays there; Personal doesn't show it
//  4. a website opened in the profile lives in its sidebar only
//  5. moving a conversation from Personal to the profile
//   pnpm --filter @w4/desktop build && node scripts/profiles-test.mjs
// Requires Synapse, the API and the crew.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-profiles");
const USER_DATA = join(HARNESS, "userdata-profiles");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `profiles.${stamp}@example.com`;

const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end("<!doctype html><title>Side project board</title><body style='font:20px -apple-system;padding:40px'><h1>Side project board</h1><p>Ideas, tasks, links.</p></body>");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}/`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "room:Noa",
  "wait:Hi, I'm Noa",
  "sleep:1200",
  "shot:01-personal",
  // 1. Drag the sidebar's edge.
  "drag-sidebar:380",
  "sleep:600",
  "shot:02-wider-sidebar",
  // 2. A new profile.
  "click:New profile",
  "wait:Like a space in Arc",
  "type:Side project=Side project",
  "click:🎨",
  "click:Create profile",
  "wait:Side project is ready",
  "sleep:1200",
  "shot:03-new-profile",
  // 3. A conversation started in it stays in it.
  "go:agent=yael",
  "wait:You'll set up",
  "dialog-click:Start a conversation",
  "wait:I'm Yael",
  "sleep:1500",
  "shot:04-yael-in-side-project",
  // 4. A website opened here lives here.
  `open-url:${SITE}`,
  "wait:Side project board",
  "sleep:2000",
  "shot:05-site-in-side-project",
  // Back to Personal: neither shows.
  "click:Personal profile",
  // What's on screen follows the profile: back to Noa's conversation, not the site.
  "wait-el:[aria-label='Message Noa…']",
  "sleep:1500",
  "shot:06-back-to-personal",
  // 5. Move Noa to the profile.
  "click:Options for Noa",
  "click:Move to Side project",
  "wait:Moved to Side project",
  "sleep:800",
  "click:Side project profile",
  "sleep:1500",
  "shot:07-noa-moved",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "profiles.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `prof_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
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
server.close();
console.log(`[profiles] screenshots in ${OUT}`);
console.log(failed ? "[profiles] FAILED" : "[profiles] PASS");
process.exit(failed ? 1 : 0);
