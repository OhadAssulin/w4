#!/usr/bin/env node
// Agents' apps as sidebar tabs, in the real app. Noa makes a shortlist app:
//  1. "Add to sidebar" from its card's menu: a tab in Recent; clicking it shows the
//     app on its own (live), with its conversation a click away
//  2. the filters beside the profile's name: apps, chats, websites, all; your name for the tab
//  3. the tab pinned, then a favorite (from its menu); closed from its header
//     (the app stays in the conversation); added again
//  4. "Delete quiet apps": off by default; on, as if 8 days from now, the tab closes
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/sidebar-apps-test.mjs
// Requires Synapse, the API and the crew (Noa makes the app).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/sidebar-apps");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.sidebarapps.${stamp}@example.com` };
const MENU = "[role='menu']";
const OPTIONS = "[data-app] [aria-label^='Options for']";

const steps = [
  ...signUp(me),
  "room:Noa",
  "type:Message Noa…=Find me 3 electric guitars under $800 for blues. Put them in a shortlist app.",
  "key:Enter",
  "sent",
  "wait:Open app",
  "gone-el:[data-typing]",
  // 1. A tab from its card's menu; on its own.
  "context:Open app",
  `click-in:${MENU}|Add to sidebar`,
  "wait:Added to the sidebar",
  "wait-el:[data-zone='recent'] [data-app]",
  "recent-order",
  "click-el:[data-app] > button",
  "wait-el:[data-app-tab] iframe",
  "wait-view:app",
  "sleep:2500",
  "shot:1-app-on-its-own",
  // 2. Filters.
  "click:Show apps",
  "sleep:400",
  "shot:2-filter-apps",
  "click:Show chats",
  "gone-el:[data-app]",
  "wait-el:[data-room]",
  "sleep:300",
  "shot:3-filter-chats",
  "click:Show websites",
  "wait:No websites here",
  "click:Show all",
  "wait-el:[data-app]",
  // Your name for it: in the sidebar and over the app.
  `click-el:${OPTIONS}`,
  `click-in:${MENU}|Rename…`,
  "type:Tab name=My guitars",
  "dialog-click:Save",
  "gone-el:[role='dialog']",
  "wait-el:[aria-label='Options for My guitars']",
  "wait-text-in:[data-app-tab] h1|My guitars",
  // 3. Pinned, then a favorite; closed from its header; added again.
  `click-el:${OPTIONS}`,
  `click-in:${MENU}|Pin to top`,
  "wait-el:[data-zone='pinned'] [data-app]",
  "pinned-order",
  `click-el:${OPTIONS}`,
  `click-in:${MENU}|Add to favorites`,
  "wait-el:[data-fav-key^='app:']",
  "favorites-order",
  "sleep:500",
  "shot:4-favorite",
  "click-el:[data-fav-key^='app:'] > button",
  "wait-el:[data-app-tab] iframe",
  "click:Close tab",
  "gone-el:[data-fav-key^='app:']",
  "wait-view:room",
  "wait:Open app",
  "context:Open app",
  `click-in:${MENU}|Add to sidebar`,
  "wait-el:[data-zone='recent'] [data-app]",
  // 4. Quiet apps: off at first; on, a week and a day from now it closes.
  "go:settings=conversations",
  "wait:Delete quiet apps",
  "conv-prefs",
  "auto-delete-in:8",
  "click:Delete quiet apps",
  "wait-conv:autoDeleteApps=true",
  "sleep:400",
  "shot:5-settings",
  "auto-delete-in:8",
  "wait:Closed 1 app tab not used in 7 days",
  "gone-el:[data-app]",
  "state",
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "userdata"), { recursive: true });
writeFileSync(join(OUT, "steps.json"), JSON.stringify(steps));
const env = { ...process.env, W4_SCREENSHOT: OUT, W4_USER_DATA: join(OUT, "userdata"), W4_HARNESS_SCRIPT: join(OUT, "steps.json") };
delete env.W4_API_URL;
delete env.W4_HOMESERVER_URL;
const child = spawn(join(ROOT, "node_modules/.bin/electron"), ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
const failures = [];
const results = new Map();
const read = (d) => {
  for (const line of d.toString().split("\n")) {
    if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
    console.log(line.slice(0, 300));
    if (/→ (not found|no input|timeout|no room|phase is|error:|failed|unknown|still there)/i.test(line)) failures.push(line);
    const m = /\[harness\] (.+?) → (.*) \(\d+ ms\)$/.exec(line);
    if (m) results.set(m[1], [...(results.get(m[1]) ?? []), m[2]]);
  }
};
child.stdout.on("data", read);
child.stderr.on("data", read);
child.on("exit", () => {
  const check = (ok, what) => {
    console.log(`[sidebar-apps] ${ok ? "ok" : "FAILED"}: ${what}`);
    if (!ok) failures.push(what);
  };
  const recent = results.get("recent-order")?.[0] ?? "";
  check(recent.startsWith("app:"), `the new tab is at the top of Recent (${recent})`);
  check((results.get("pinned-order")?.[0] ?? "").includes("app:"), `pinned (${results.get("pinned-order")})`);
  check((results.get("favorites-order")?.[0] ?? "").startsWith("app:"), `a favorite (${results.get("favorites-order")})`);
  const prefs = JSON.parse(results.get("conv-prefs")?.[0] ?? "{}");
  check(prefs.autoDeleteApps === false, `"Delete quiet apps" is off by default (${JSON.stringify(prefs)})`);
  const [off, on] = results.get("auto-delete-in:8") ?? [];
  check(off === "ok (none)", `off, nothing closes (${off})`);
  check((on ?? "").includes("closed: app:"), `on, the quiet tab closes (${on})`);
  console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `APP TABS WORKED. Screenshots in ${OUT}`);
  process.exit(failures.length ? 1 : 0);
});
