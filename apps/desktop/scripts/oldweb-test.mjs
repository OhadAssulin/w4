#!/usr/bin/env node
// Old Web as sidebar tabs, with Arc-style pinning that survives a restart.
// Serves a local test site that counts visits (localStorage) and sets a login
// cookie, then drives the real app twice with the same profile:
//   1st launch: open the site, pin it, browse to page 2, open another (unpinned)
//               site, switch to a conversation and back.
//   2nd launch: both sites are back in the sidebar (asleep); the pinned one wakes
//               on page 2; "Back to pinned page" returns to where it was pinned,
//               still signed in (the cookie comes back, the visit count goes on).
// Every request reaches the site as Chrome's (no "Electron" or "W4" in its user agent).
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/oldweb-test.mjs
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/oldweb");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.web.${stamp}@example.com` };

const ICON = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJ0lEQVR4nGNkYPj/n4ECwESJ5lEDRg0YNWDUgFEDRg0YNWDUAEoBAMA6Ah/XEN8iAAAAAElFTkSuQmCC", "base64");
const cookiesSeen = [];
const agentsSeen = new Set();
const page = (title, body) => `<!doctype html><title>${title}</title><link rel="icon" href="/favicon.png"><body style="font:16px system-ui;padding:40px">${body}</body>`;
const server = createServer((req, res) => {
  const cookie = /w4login=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? null;
  agentsSeen.add(req.headers["user-agent"] ?? "");
  if (req.url === "/favicon.png") return res.writeHead(200, { "content-type": "image/png" }).end(ICON);
  if (req.url === "/" ) cookiesSeen.push(cookie);
  const headers = { "content-type": "text/html", ...(cookie ? {} : { "set-cookie": `w4login=signed-in-${stamp}; Max-Age=86400; Path=/` }) };
  const script = `<script>const n = Number(localStorage.visits || 0) + 1; localStorage.visits = n; document.getElementById("v").textContent = n;</script>`;
  if (req.url === "/page2") return res.writeHead(200, headers).end(page("Second page", "<h1>Second page</h1>"));
  if (req.url === "/other") return res.writeHead(200, headers).end(page("Another site", "<h1>Another site</h1>"));
  res.writeHead(200, headers).end(page("W4 Test Site", `<h1>W4 Test Site</h1><p>Visits: <b id="v">0</b></p><p>Login: ${cookie ?? "new"}</p>${script}`));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}`;
const PIN = "Pin this site (stays in the sidebar, keeps you signed in)";

const first = [
  ...signUp(me),
  `open-url:${SITE}/`,
  "wait:W4 Test Site",
  "sleep:1200",
  "shot:1-site-open",
  `click:${PIN}`,
  "sleep:500",
  `type:Address=${SITE}/page2`,
  "click:Go",
  "wait:Second page",
  `open-url:${SITE}/other`,
  "wait:Another site",
  "sleep:800",
  "room:Noa",
  "sleep:800",
  "shot:2-sidebar-with-sites",
  "click:Second page",
  "sleep:1000",
  "shot:3-back-on-pinned",
  "state",
];
const second = [
  "ready",
  "phase:ready",
  "wait:Second page",
  "wait:Another site",
  "sleep:800",
  "shot:4-restored-asleep",
  "click:Second page",
  "sleep:1500",
  "web-js:return document.title",
  "context:Second page",
  "click:Back to pinned page",
  "sleep:1500",
  "web-js:return document.body.innerText.replace(/\\s+/g, ' ')",
  "shot:5-back-to-pinned",
  "state",
];

function run(name, steps, userData) {
  const script = join(OUT, `${name}.json`);
  writeFileSync(script, JSON.stringify(steps));
  const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: userData, W4_HARNESS_SCRIPT: script };
  delete env.W4_API_URL;
  delete env.W4_HOMESERVER_URL;
  return new Promise((resolve) => {
    const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    const failures = [];
    const read = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
        console.log(`${name} ${line}`);
        if (/→ (not found|no input|timeout|no room|phase is|error:|no web page)/.test(line)) failures.push(line);
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", () => resolve(failures));
  });
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const userData = join(OUT, "userdata");
const failures = [...(await run("first", first, userData)), ...(await run("second", second, userData))];
server.close();
const kept = cookiesSeen.length >= 2 && cookiesSeen.at(-1) === `signed-in-${stamp}`;
console.log(`cookies the site saw on "/": ${JSON.stringify(cookiesSeen)} → ${kept ? "session kept across restart" : "SESSION LOST"}`);
if (!kept) failures.push("session not kept");
const agents = [...agentsSeen];
const chromeLike = agents.length > 0 && agents.every((ua) => / Chrome\/\d+\.0\.0\.0 Safari\/537\.36$/.test(ua) && !/Electron|W4/.test(ua));
console.log(`user agents the site saw: ${JSON.stringify(agents)} → ${chromeLike ? "Chrome's" : "NOT CHROME'S"}`);
if (!chromeLike) failures.push("websites don't see Chrome's user agent");
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `OLD WEB WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
