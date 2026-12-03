#!/usr/bin/env node
// The draggable line between the chat and an app. Scout makes a shortlist app;
// it opens beside the chat; the divider is dragged right then left (through the
// app's iframe), nudged with the arrow keys, reset with a double-click, and the
// width it was left at survives switching conversations.
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/split-test.mjs
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/split");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.split.${stamp}@example.com` };

const steps = [
  ...signUp(me),
  "room:Scout",
  "type:Message Scout…=Find me 3 electric guitars under $800 for blues. Put them in a shortlist app.",
  "key:Enter",
  "sent",
  "wait:Open app",
  "gone-el:[data-typing]",
  "click:Open app",
  "layout:split",
  "sleep:1500",
  "split-width",
  "shot:1-default",
  "drag-split:700",
  "sleep:400",
  "shot:2-dragged-wider",
  "drag-split:340",
  "split-key:ArrowRight",
  "split-key:ArrowRight",
  "sleep:300",
  "shot:3-dragged-narrower",
  "drag-split:5000", // clamps so the app keeps its minimum width
  "split-reset",
  "drag-split:600",
  "go:home",
  "room:Scout",
  "layout:split",
  "sleep:800",
  "split-width",
  "shot:4-remembered",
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
const read = (d) => {
  for (const line of d.toString().split("\n")) {
    if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
    console.log(line);
    if (/→ (not found|no input|timeout|no room|phase is|error:|NO COVER)/.test(line)) failures.push(line);
  }
};
child.stdout.on("data", read);
child.stderr.on("data", read);
child.on("exit", () => {
  console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `SPLIT DIVIDER WORKED. Screenshots in ${OUT}`);
  process.exit(failures.length ? 1 : 0);
});
