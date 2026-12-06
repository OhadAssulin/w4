// The sidebar's two modes (Arc / Dia), in the real app:
//  1. docked on the left, as before
//  2. undocked: hidden, the conversation gets the window; the cursor at the
//     left edge slides it out over the content; past its right border it slides back in at once
//  3. over a website too (the page moves aside while it's out)
//  4. "Keep the sidebar open" docks it again
//   pnpm --filter @w4/desktop build && node scripts/sidebar-modes-test.mjs
// Requires Synapse, the API and the crew.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "./electron-env.mjs";
import { SIGNIN_STEPS } from "./harness-steps.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-sidebar-modes");
const USER_DATA = join(HARNESS, "userdata-sidebar-modes");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `sidebar.${stamp}@example.com`;

const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end("<!doctype html><title>Wide page</title><body style='margin:0;font:22px -apple-system'><div style='padding:40px;background:linear-gradient(90deg,#f3e9ff,#e8f4ff)'><h1>Wide page</h1><p>Left edge text that the sidebar moves aside.</p></div></body>");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}/`;

const PANEL = "[aria-label='Sidebar (undocked)']";
/** Points on the window's left wall (x = 0) in the 1440×900 harness window. */
const WALL = ["0,6", "0,450", "0,880"];
const atWall = (p) => [`mouse:${p}`, `wait-el:${PANEL}[data-open]`, `mouseleave:${PANEL}`, `gone-el:${PANEL}[data-open]`];
const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "room:Noa",
  "wait:Hi, I'm Noa",
  "sleep:1200",
  "shot:01-docked",
  // 2. Undock: hidden, the conversation gets the whole window.
  "click:Hide the sidebar: it slides out at the left edge (⌘\\)",
  `wait-el:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "sleep:800",
  "shot:02-undocked",
  // The cursor at the left edge: out it slides, over the conversation.
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  "sleep:600",
  "shot:03-slides-out",
  // Still in its column, it stays: the page saying the cursor left it (over a website, the page is
  // on top for a moment as it slides out), then moving right inside it.
  `mouseleave:${PANEL}@60,420`,
  "sleep:400",
  `wait-el:${PANEL}[data-open]`,
  "mouse:150,420",
  "sleep:400",
  `wait-el:${PANEL}[data-open]`,
  // Past its right border: back in at once (checked below: closing starts within 120 ms).
  `mouseleave:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "sleep:400",
  "shot:04-tucked-in",
  // Anywhere on the wall, right at the edge: top, middle, bottom. (In the real window a
  // drag region there would get no mouse events; the mouse step checks that too.)
  ...WALL.flatMap(atWall),
  // 3. Over a website: the page moves aside while it's out.
  `open-url:${SITE}`,
  "wait:Wide page",
  "sleep:2000",
  "shot:05-site-undocked",
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  "sleep:900",
  "shot:06-site-with-sidebar",
  // Over the website too: in its column it stays; moved past its right border, it goes.
  `mouseleave:${PANEL}@60,420`,
  "sleep:400",
  `wait-el:${PANEL}[data-open]`,
  "mouse:700,420",
  `gone-el:${PANEL}[data-open]`,
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  `mouseleave:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  ...WALL.flatMap(atWall),
  // 4. Dock it again.
  "room:Noa",
  "sleep:600",
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  "sleep:400",
  "click:Keep the sidebar open (⌘\\)",
  `gone-el:${PANEL}`,
  "sleep:800",
  "shot:07-docked-again",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "sidebar-modes.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `side_${stamp.slice(-5)}`))));

let failed = false;
/** How long the panel took to start sliding back after each time the cursor left it. */
const closes = [];
let left = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      const result = line.includes("[harness]") ? (line.split(" → ")[1] ?? "") : "";
      if (/^(not found|timeout|no input|still there|failed)/i.test(result)) failed = true;
      if (!line.includes("[harness]")) continue;
      if (line.includes(`gone-el:${PANEL}[data-open]`) && left) closes.push(Number(line.match(/\((\d+) ms\)\s*$/)?.[1] ?? NaN));
      left = line.includes(`mouseleave:${PANEL}`);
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
console.log(`[sidebar-modes] closing after the cursor left (ms): ${closes.join(", ")}`);
if (closes.length < 8 || closes.some((ms) => !(ms <= 120))) failed = true;
console.log(`[sidebar-modes] screenshots in ${OUT}`);
console.log(failed ? "[sidebar-modes] FAILED" : "[sidebar-modes] PASS");
process.exit(failed ? 1 : 0);
