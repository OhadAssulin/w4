#!/usr/bin/env node
// An app's sidebar tab opened before its conversation (the real app, two launches):
//  1. Noa makes a shortlist app; "Add to sidebar"; then you're in another
//     conversation (Haring's), the one W4 opens next time
//  2. W4 again, the same device: it opens Haring's conversation (where you left off),
//     and the app's tab, clicked straight away, shows the app
//     (it used to stay on "Opening…" forever: nothing built its conversation's
//     timeline while only the app was on screen)
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/app-tab-reopen-test.mjs
//   (--reopen-only: just launch 2, on the last run's device)
// Requires Synapse, the API and the crew (Noa makes the app).
import { rmSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { runSolo } from "./lib/solo.mjs";

const OUT = join(import.meta.dirname, "../.harness/app-tab-reopen");
const userData = join(OUT, "userdata");
const s = Date.now().toString(36).slice(-5);
const MENU = "[role='menu']";

const setup = [
  ...signUp({ name: "Ava Stone", handle: `atr_${s}`, email: `ava.tabreopen.${s}@example.com` }),
  "room:Noa",
  "type:Message Noa…=Find me 3 electric guitars under $800 for blues. Put them in a shortlist app.",
  "key:Enter",
  "sent",
  "wait:Open app",
  "gone-el:[data-typing]",
  "context:Open app",
  `click-in:${MENU}|Add to sidebar`,
  "wait-el:[data-zone='recent'] [data-app]",
  // The last conversation is someone else's, so the next launch doesn't open Noa's.
  "go:agent=haring",
  "wait:Your guide to Final Art",
  "dialog-click:Start a conversation",
  "wait-view:room",
  "wait-text-in:[data-room] [aria-current='page']|Haring",
  "sleep:1500",
  "state",
];

const reopen = [
  "ready",
  // Launch opens the last conversation (it used to stay home: "loaded" came before the room list).
  "wait-view:room",
  "wait-text-in:[data-room] [aria-current='page']|Haring",
  "wait-el:[data-app] > button",
  "click-el:[data-app] > button",
  "wait-view:app",
  "wait-el:[data-app-tab] iframe@30",
  "sleep:2000",
  "shot:1-app-tab-after-relaunch",
  "state",
];

const failures = [];
const expect = (what, ok) => {
  console.log(`[app-tab-reopen] ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failures.push(what);
};

if (!process.argv.includes("--reopen-only")) {
  rmSync(OUT, { recursive: true, force: true });
  const a = await runSolo({ name: "setup", steps: setup, out: OUT, userData, tag: "[setup]" });
  expect("Noa's app is a sidebar tab, and Haring's conversation is the last one open", !a.failed);
}
if (!failures.length) {
  const b = await runSolo({ name: "reopen", steps: reopen, out: OUT, userData, tag: "[reopen]" });
  expect("after a relaunch, W4 is back in the last conversation", b.lines.some((l) => l.includes("wait-view:room → ok")));
  expect("after a relaunch, the app's tab opens before its conversation", !b.failed);
  if (b.lines.some((l) => l.includes("timeout waiting for [data-app-tab] iframe"))) console.log("[app-tab-reopen] the tab stayed on \"Opening…\"");
}
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `APP TAB REOPENED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
