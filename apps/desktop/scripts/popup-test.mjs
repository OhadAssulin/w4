#!/usr/bin/env node
// Websites' own windows as popups over W4 (main/oldweb/popups.ts), in the real app.
// A local test site opens windows the way sites do:
//   1. window.open with a size (a sign-in): a popup covering most of the window (not
//      the size asked for), still the site's (window.opener), which reports back to
//      the page that opened it and closes itself
//   2. a popup's own popup goes over it; Close takes the top one away
//   3. "Open as a tab": the same page becomes a tab (nothing reloads, its opener stays)
//   4. a link to a new tab (target=_blank) is still a tab, never a popup
//   5. "Open as a tab in full screen": a tab, in W4's full screen
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/popup-test.mjs
// Requires Synapse and the API (sign-up), like the other harness tests.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/popups");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.popup.${stamp}@example.com` };

const page = (title, body) => `<!doctype html><title>${title}</title><body style="font:16px -apple-system,system-ui;margin:0;padding:40px">${body}</body>`;
const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  const path = new URL(req.url, "http://x").pathname;
  if (path === "/signin") return res.end(page("Sign in", "<h1>Sign in to Opener</h1><p>A sign-in window, as sites open them.</p>"));
  if (path === "/docs") return res.end(page("Docs", `<h1>Docs</h1><p>A page in its own window.</p><a id="tab" target="_blank" href="/tabbed">A link to a new tab</a>`));
  if (path === "/tabbed") return res.end(page("Tabbed page", "<h1>Tabbed page</h1>"));
  // The opener: shows what its popups report back.
  res.end(page("Opener page", `<h1>Opener page</h1><script>addEventListener("message", (e) => { document.title = "Signed in: " + e.data })</script>`));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}`;

const POPUP = "[data-web-popup]";
/** [step, check of its result] (a check: the result must match). */
const steps = [
  ...signUp(me).map((s) => [s]),
  [`open-url:${SITE}/`],
  ["wait:Opener page"],
  ["sleep:1000"],
  // 1. A sign-in window.
  ["web-js:window.open('/signin', 'signin', 'width=480,height=640'); return 'opened'", /^opened$/],
  [`wait-el:${POPUP}`],
  ["wait-el:[role='dialog'][aria-label='Sign in']"],
  ["sleep:1200"],
  ["shot:1-sign-in-popup"],
  // Most of the window, whatever size was asked for; still the opener's.
  ["popup-js:return [document.title, Boolean(window.opener), innerWidth > 1000 && innerHeight > 700].join('|')", /^Sign in\|true\|true$/],
  ["popup-js:setTimeout(() => { window.opener.postMessage('token-123', '*'); window.close(); }, 50); return 'closing'", /^closing$/],
  [`gone-el:${POPUP}`],
  ["web-js:return document.title", /^Signed in: token-123$/],
  // 2. A popup's popup, over it; Close takes it away.
  ["web-js:window.open('/docs', '_blank', 'popup'); return 'opened'", /^opened$/],
  ["wait-el:[role='dialog'][aria-label='Docs']"],
  ["sleep:800"],
  ["popup-js:window.open('/signin', 'inner', 'width=300,height=300'); return 'opened'", /^opened$/],
  ["wait-el:[role='dialog'][aria-label='Sign in']"],
  ["sleep:800"],
  ["popup-js:return document.title", /^Sign in$/],
  [`click-in:${POPUP}|Close`],
  ["wait-el:[role='dialog'][aria-label='Docs']"],
  ["sleep:800"],
  ["popup-js:return document.title", /^Docs$/],
  ["shot:2-docs-popup"],
  // 3. Open as a tab: the same page (its mark survives, so nothing reloaded).
  ["popup-js:window.__mark = 42; return 'marked'", /^marked$/],
  [`click-in:${POPUP}|Open as a tab`],
  [`gone-el:${POPUP}`],
  ["wait-el:[data-title-kind='site']"],
  ["sleep:1200"],
  ["web-js:return [document.title, window.__mark, Boolean(window.opener)].join('|')", /^Docs\|42\|true$/],
  ["shot:3-docs-as-a-tab"],
  // 4. A link to a new tab stays a tab.
  ["web-js:document.getElementById('tab').click(); return 'clicked'", /^clicked$/],
  ["sleep:1500"],
  ["web-js:return document.title", /^Tabbed page$/],
  [`gone-el:${POPUP}`],
  // 5. Open as a tab in full screen.
  ["web-js:window.open('/docs', 'again', 'width=400,height=300'); return 'opened'", /^opened$/],
  ["wait-el:[role='dialog'][aria-label='Docs']"],
  ["sleep:1000"],
  [`click-in:${POPUP}|Open as a tab in full screen`],
  [`gone-el:${POPUP}`],
  ["wait:Exit full screen"],
  ["gone-el:[data-title-kind='site']"],
  ["sleep:1200"],
  ["web-js:return document.title", /^Docs$/],
  ["shot:4-tab-in-full-screen"],
];

function run(list, userData) {
  const script = join(OUT, "steps.json");
  writeFileSync(script, JSON.stringify(list.map(([s]) => s)));
  const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: userData, W4_HARNESS_SCRIPT: script };
  delete env.W4_API_URL;
  delete env.W4_HOMESERVER_URL;
  return new Promise((resolve) => {
    const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    const failures = [];
    let at = 0;
    const read = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
        console.log(line);
        const m = /\[harness\] (.*?) → (.*) \(\d+ ms\)$/.exec(line);
        if (!m) continue;
        const [step, result] = [m[1], m[2]];
        // Steps report in order: match each result to its step's check.
        while (at < list.length && list[at][0] !== step) at++;
        const check = list[at]?.[1];
        at++;
        if (/^(not found|no input|timeout|no room|phase is|error:|no web page|no website popup|still there|failed)/.test(result)) failures.push(line);
        else if (check && !check.test(result)) failures.push(`${step} → ${result} (wanted ${check})`);
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", () => resolve(failures));
  });
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const failures = await run(steps, join(OUT, "userdata"));
server.close();
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `POPUPS WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
