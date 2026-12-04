// Threads, websites in the sidebar and full screen, end to end in the real app:
//  1. start a thread on a message (message menu → "Start a thread"), reply there;
//     Noa answers inside the thread and the message shows "2 replies"
//  2. a website opens as a row in the left sidebar, like a conversation, and pins
//  3. the full-screen button gives the page the window; Esc brings W4 back
//   pnpm --filter @w4/desktop build && node scripts/threads-sites-test.mjs
// Requires Synapse, the API and the crew (Noa).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-threads-sites");
const USER_DATA = join(HARNESS, "userdata-threads-sites");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `threads.${stamp}@example.com`;

const page = (title, body) =>
  `<!doctype html><html><head><title>${title}</title><style>body{font:18px/1.5 -apple-system,sans-serif;margin:0;padding:48px;background:linear-gradient(#e8f1fb,#fff)}h1{font-size:40px;margin:0 0 12px}</style></head><body><h1>${title}</h1><p>${body}</p></body></html>`;
const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(page("Lisbon food guide", "Pastéis de nata, grilled sardines and the best tascas in Alfama."));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}/`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "room:Noa",
  "wait:Hi, I'm Noa",
  "sleep:1500",
  // 1. A thread on Noa's hello.
  "click:More actions",
  "click:Start a thread",
  "wait:No replies yet",
  "sleep:600",
  "shot:01-thread-empty",
  "type:Reply in thread…=Which fish is easiest for a first sushi night at home? One line please.",
  "key:Enter",
  "sent",
  "wait:2 replies",
  "gone-el:[data-typing]",
  "sleep:4000",
  "shot:02-thread-answered",
  // 2. A website in the sidebar, pinned like a conversation.
  `open-url:${SITE}`,
  "wait:Lisbon food guide",
  "sleep:2500",
  "shot:03-site-in-sidebar",
  "click:Pin this site (stays in the sidebar, keeps you signed in)",
  "sleep:1500",
  "shot:04-site-pinned",
  // 3. Full screen and back.
  "click:Full screen (Esc to leave)",
  "wait:Exit full screen",
  "sleep:1500",
  "shot:05-full-screen",
  "key:Escape",
  // The header (with its full-screen button) is back.
  "wait-el:[aria-label='Full screen (Esc to leave)']",
  "sleep:1200",
  "shot:06-back",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "threads-sites.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `threads_${stamp.slice(-5)}`))));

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
console.log(`[threads-sites] screenshots in ${OUT}`);
console.log(failed ? "[threads-sites] FAILED" : "[threads-sites] PASS");
process.exit(failed ? 1 : 0);
