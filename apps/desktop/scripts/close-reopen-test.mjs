#!/usr/bin/env node
// Closing W4's window on a Mac and opening it again from the Dock (the real app):
// the window hides and comes back, the same one (W4 was starting itself a second
// time and failing: "Failed to register protocol: app"), and W4 still works.
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/close-reopen-test.mjs
// Needs the stack, API, the crew and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { runSolo } from "./lib/solo.mjs";

const OUT = join(import.meta.dirname, "../.harness/close-reopen");
const s = Date.now().toString(36).slice(-5);
const steps = [
  ...signUp({ name: "Ava Stone", handle: `acr_${s}`, email: `ava.reopen.${s}@example.com` }),
  "room:Noa",
  "wait:Hi, I'm Noa",
  "close-window",
  "sleep:1500",
  "dock-click",
  "dock-click",
  "type:Message Noa…=Still here after closing the window?",
  "key:Enter",
  "sent",
  "wait:Still here after closing the window?",
  "close-window",
  "dock-click",
  "shot:1-back-from-the-dock",
  "state",
];

const { failed, lines } = await runSolo({ name: "close-reopen", steps, out: OUT, userData: join(OUT, "userdata"), tag: "[close-reopen]" });
const closes = lines.filter((l) => l.includes("[harness] close-window → ok"));
const backs = lines.filter((l) => l.includes("[harness] dock-click → ok (visible=true)"));
const ok = !failed && closes.length === 2 && backs.length === 3 && lines.some((l) => l.includes("[harness] state →"));
console.log(ok ? "[close-reopen] PASS: the window hides on close and comes back from the Dock" : `[close-reopen] FAILED (closed ${closes.length}/2, back ${backs.length}/3)`);
process.exit(ok ? 0 : 1);
