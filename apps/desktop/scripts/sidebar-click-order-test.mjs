#!/usr/bin/env node
// Clicking a website in the sidebar never moves it: Recent lists websites by
// when they were opened, not when they were last shown. Serves two local test
// sites, opens one then the other, clicks back and forth between their rows,
// and checks that the websites' order in Recent is the same after every click.
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/sidebar-click-order-test.mjs
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/sidebar-click-order");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.order.${stamp}@example.com` };

const page = (title) => `<!doctype html><title>${title}</title><body style="font:16px system-ui;padding:40px">${title}</body>`;
const server = createServer((req, res) => res.writeHead(200, { "content-type": "text/html" }).end(page(req.url === "/b" ? "Site Bravo" : "Site Alpha")));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}`;

const click = (title) => [`click:${title}`, "sleep:1000", "recent-order"];
const steps = [
  ...signUp(me),
  `open-url:${SITE}/a`,
  "wait:Site Alpha",
  `open-url:${SITE}/b`,
  "wait:Site Bravo",
  "sleep:1000",
  "recent-order",
  ...click("Site Alpha"),
  ...click("Site Bravo"),
  ...click("Site Alpha"),
  "shot:sidebar-after-clicks",
  "state",
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const script = join(OUT, "steps.json");
writeFileSync(script, JSON.stringify(steps));
const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: join(OUT, "userdata"), W4_HARNESS_SCRIPT: script };
delete env.W4_API_URL;
delete env.W4_HOMESERVER_URL;

const failures = [];
const orders = [];
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const read = (d) => {
    for (const line of d.toString().split("\n")) {
      if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
      console.log(line.slice(0, 240));
      if (/→ (not found|no input|timeout|no room|phase is|error:)/.test(line)) failures.push(line);
      // Only the websites: a conversation may rise with a new message, which is fine.
      const order = line.match(/\[harness\] recent-order → (.*?) \(\d+ ms\)/)?.[1];
      if (order) orders.push(order.split("+").filter((e) => e.startsWith("site:")).join(" + "));
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  child.on("exit", resolve);
});
server.close();

console.log(`websites in Recent, before and after each click:\n  ${orders.join("\n  ")}`);
if (orders.length !== 4) failures.push(`expected 4 readings of Recent, got ${orders.length}`);
if (orders[0] !== "site:Site Bravo + site:Site Alpha") failures.push(`newest website should be on top: ${orders[0]}`);
if (new Set(orders).size !== 1) failures.push("clicking a website moved it");
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `PASS: clicking never moved a website. Screenshot in ${OUT}`);
process.exit(failures.length ? 1 : 0);
