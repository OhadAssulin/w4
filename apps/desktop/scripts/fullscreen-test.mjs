// A website's full screen and the window's, in the real app (a visible window: a
// hidden one can't go full screen):
//  1. the window in full screen (the green button); a website's full screen, then
//     "Exit full screen": the website's ends, the window stays in full screen (the bug: it left)
//  2. the same, leaving with Esc while the page has the keyboard
//  3. the page's own full screen (a video's button) and Esc in it: the window stays
//  4. Esc in a page outside W4's full screen is the page's: the window stays
//  5. the window not in full screen: W4's full screen puts it there, and leaving takes it out
//   pnpm --filter @w4/desktop build && node scripts/fullscreen-test.mjs
// Requires Synapse, the API and the crew. Shows a window on the left half of the screen.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "./electron-env.mjs";
import { SIGNIN_STEPS } from "./harness-steps.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-fullscreen");
const USER_DATA = join(HARNESS, "userdata-fullscreen");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `fullscreen.${stamp}@example.com`;

const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end("<!doctype html><title>Video page</title><body style='margin:0;font:22px -apple-system'><div style='padding:40px;background:#e8f4ff'><h1>Video page</h1></div></body>");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}/`;

const BAR = "[data-title-kind='site']";
// A half-screen window hides the friends step's heading (as in lib/duo.mjs): "Done" is waited for instead.
const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:") && s !== "wait:Better with your people.").map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const enterW4 = ["click:Full screen (Esc to leave)", "wait:Exit full screen", `gone-el:${BAR}`];
const steps = [
  ...onboarding,
  "window-state",
  `open-url:${SITE}`,
  `wait-el:${BAR}`,
  "sleep:1500",
  "window-state",
  // Not in full screen yet (so step 1 really puts it there).
  "expect-fullscreen:off",
  // 1. The window in full screen, then the website's, then out of the website's.
  "window-fullscreen:on",
  ...enterW4,
  "expect-fullscreen:on",
  "shot:01-website-full-screen",
  "click:Exit full screen",
  `wait-el:${BAR}`,
  "expect-fullscreen:on",
  "shot:02-out-of-the-websites",
  // 2. Esc in the page.
  ...enterW4,
  "web-chord:Escape",
  `wait-el:${BAR}`,
  "expect-fullscreen:on",
  // 3. The page's own full screen, out by its own button, then by Esc.
  "web-fullscreen:on",
  "web-js:return String(Boolean(document.fullscreenElement))",
  "web-fullscreen:off",
  "expect-fullscreen:on",
  "web-fullscreen:on",
  "web-chord:Escape",
  "sleep:800",
  "web-js:return String(Boolean(document.fullscreenElement))",
  "expect-fullscreen:on",
  // 4. Esc outside W4's full screen: the page's.
  "web-chord:Escape",
  "expect-fullscreen:on",
  // 5. Not in full screen: W4's puts the window there, and takes it out again.
  "window-fullscreen:off",
  ...enterW4,
  "expect-fullscreen:on",
  "click:Exit full screen",
  `wait-el:${BAR}`,
  "expect-fullscreen:off",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "fullscreen.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `full_${stamp.slice(-5)}`))));

let failed = false;
/** What `document.fullscreenElement` said: in the page's full screen, then after Esc. */
const pageFull = [];
await new Promise((resolve) => {
  const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script, W4_HARNESS_SIDE: "left" };
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (!line.includes("[harness]")) continue;
      const result = line.split(" → ")[1] ?? "";
      if (/^(not found|timeout|no input|still there|failed|no web page|error)/i.test(result)) failed = true;
      if (line.includes("web-js:")) pageFull.push(result.split(" (")[0]);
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
if (pageFull.join(",") !== "true,false") {
  failed = true;
  console.log(`[fullscreen] the page's own full screen: wanted on, then off after Esc; got ${pageFull.join(", ")}`);
}
console.log(failed ? "[fullscreen] FAILED" : "[fullscreen] PASS");
process.exit(failed ? 1 : 0);
