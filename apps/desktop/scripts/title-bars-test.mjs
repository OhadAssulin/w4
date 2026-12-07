// Title bars and the address bar, shown or hidden, in the real app (real key presses):
//  1. ⇧⌘B in a conversation hides every conversation's title bar, not websites'
//  2. on a website, with the page focused: ⇧⌘B hides every website's title bar, ⇧⌘L the
//     address bar, and the page starts right at the top (no strip above it); the cursor at
//     the page's top (the main process sees it there) slides the title bar down
//  3. back in the conversation it's still hidden; ⇧⌘B shows it again
//  4. Settings says so; a new shortcut (⌘T is refused, it's W4's), and the View menu follows
//  5. after a restart all of it is as you left it; "Back to ⇧⌘B" puts the default back
//   pnpm --filter @w4/desktop build && node scripts/title-bars-test.mjs
// Requires Synapse, the API and the crew.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "./electron-env.mjs";
import { SIGNIN_STEPS } from "./harness-steps.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-title-bars");
const USER_DATA = join(HARNESS, "userdata-title-bars");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `titlebars.${stamp}@example.com`;

const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  const n = req.url?.includes("two") ? "Second" : "First";
  res.end(`<!doctype html><title>${n} page</title><body style='margin:0;font:22px -apple-system'><div style='padding:40px;background:linear-gradient(90deg,#f3e9ff,#e8f4ff)'><h1>${n} page</h1><p>Text at the top of the page.</p></div></body>`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}/`;

const bar = (kind, mode) => `[data-title-kind='${kind}'][data-title-bar='${mode}']`;
const ADDRESS = "input[aria-label='Address']";
const toggle = (label, on) => `[role='switch'][aria-label="${label}"][aria-checked='${on}']`;
const field = (shown) => `[aria-label='Show or hide the title bar: ${shown}. Change it']`;
const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));

const first = [
  ...onboarding,
  "room:Noa",
  "wait:Hi, I'm Noa",
  `wait-el:${bar("conversation", "docked")}`,
  "app-menu",
  "sleep:800",
  "shot:01-conversation",
  // 1. Hidden in conversations…
  "ui-chord:shift+meta+B",
  `wait-el:${bar("conversation", "undocked")}`,
  "sleep:600",
  "shot:02-conversation-hidden",
  // …but websites keep theirs.
  `open-url:${SITE}one`,
  `wait-el:${bar("site", "docked")}`,
  `wait-el:${ADDRESS}`,
  "sleep:1500",
  "shot:03-site",
  // 2. The page has the keyboard: the main process catches them.
  "web-chord:shift+meta+B",
  `wait-el:${bar("site", "undocked")}`,
  "web-chord:shift+meta+L",
  `gone-el:${ADDRESS}`,
  "sleep:1200",
  "web-bounds",
  "shot:04-site-bare",
  // The cursor at the page's top (the page has the mouse; the main process sees it): down it
  // slides, over the page; away, back up.
  "cursor:700,2",
  `wait-el:${bar("site", "undocked")} [data-open]`,
  "sleep:700",
  "shot:05-site-peek",
  "mouse:700,500",
  `gone-el:${bar("site", "undocked")} [data-open]`,
  "cursor:off",
  // Every website: another one is the same.
  `open-url:${SITE}two`,
  "wait:Second page",
  `wait-el:${bar("site", "undocked")}`,
  `wait-count:${ADDRESS}=0`,
  // 3. Still hidden in the conversation; ⇧⌘B there shows it (the websites' stays hidden).
  "room:Noa",
  `wait-el:${bar("conversation", "undocked")}`,
  "ui-chord:shift+meta+B",
  `wait-el:${bar("conversation", "docked")}`,
  // 4. Settings says so.
  "go:settings=appearance",
  `wait-el:${toggle("Show conversations' title bar", true)}`,
  `wait-el:${toggle("Show websites' title bar", false)}`,
  `wait-el:${toggle("Show websites' address bar", false)}`,
  "sleep:600",
  "shot:06-appearance",
  // A new shortcut: ⌘T is W4's, ⌥⌘H is free.
  "go:settings=shortcuts",
  `wait-el:${field("⇧⌘B")}`,
  `click-el:${field("⇧⌘B")}`,
  "wait:Press keys",
  "ui-chord:meta+T",
  "wait:already does “Open a person, agent or website”",
  "sleep:400",
  "shot:07-taken",
  "ui-chord:alt+meta+H",
  `wait-el:${field("⌥⌘H")}`,
  "sleep:400",
  "shot:08-changed",
  "app-menu",
  // The new one works; the old one doesn't any more.
  "room:Noa",
  "ui-chord:shift+meta+B",
  "sleep:500",
  `wait-el:${bar("conversation", "docked")}`,
  "ui-chord:alt+meta+H",
  `wait-el:${bar("conversation", "undocked")}`,
  // The View menu does it too.
  "app-menu-click:Show or Hide the Title Bar",
  `wait-el:${bar("conversation", "docked")}`,
  "app-menu-click:Show or Hide the Title Bar",
  `wait-el:${bar("conversation", "undocked")}`,
  "state",
];

// 5. After a restart: as you left it.
const second = [
  "ready",
  "phase:ready",
  "room:Noa",
  `wait-el:${bar("conversation", "undocked")}`,
  `open-url:${SITE}one`,
  "wait:First page",
  `wait-el:${bar("site", "undocked")}`,
  `wait-count:${ADDRESS}=0`,
  "sleep:1200",
  "shot:09-after-restart",
  "web-chord:alt+meta+H",
  `wait-el:${bar("site", "docked")}`,
  "go:settings=shortcuts",
  `wait-el:${field("⌥⌘H")}`,
  "app-menu",
  "click-el:[aria-label='Back to ⇧⌘B']",
  `wait-el:${field("⇧⌘B")}`,
  "app-menu",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
let failed = false;
const menus = [];
/** Where the page was drawn with both bars hidden. */
const bounds = [];

async function launch(name, steps) {
  const script = join(HARNESS, `title-bars-${name}.json`);
  writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `bars_${stamp.slice(-5)}`))));
  await new Promise((resolve) => {
    const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 400));
        if (!line.includes("[harness]")) continue;
        const result = line.split(" → ")[1] ?? "";
        if (/^(not found|timeout|no input|still there|failed|no web page|unknown)/i.test(result)) failed = true;
        if (line.includes("[harness] app-menu →")) menus.push(result);
        if (line.includes("[harness] web-bounds →")) bounds.push(result.split(" (")[0]);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      if (code !== 0) failed = true;
      resolve();
    });
  });
}

await launch("first", first);
await launch("second", second);
server.close();

// The View menu showed each shortcut as it was then.
const want = ["Shift+Command+B", "Alt+Command+H", "Alt+Command+H", "Shift+Command+B"];
want.forEach((accel, i) => {
  const ok = menus[i]?.includes(`Show or Hide the Title Bar=${accel}`) && menus[i]?.includes("Show or Hide the Address Bar=Shift+Command+L");
  if (!ok) {
    failed = true;
    console.log(`[title-bars] View menu #${i + 1}: wanted ${accel}, got ${menus[i]}`);
  }
});
// Both bars hidden: the page right at the top (no strip left above it).
if (JSON.parse(bounds[0] ?? "null")?.y !== 0) {
  failed = true;
  console.log(`[title-bars] the page with both bars hidden: wanted it at the top (y 0), got ${bounds[0]}`);
}
console.log(`[title-bars] screenshots in ${OUT}`);
console.log(failed ? "[title-bars] FAILED" : "[title-bars] PASS");
process.exit(failed ? 1 : 0);
