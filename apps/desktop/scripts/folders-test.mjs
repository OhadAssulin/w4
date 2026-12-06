// Folders in the sidebar, in the real app:
//  1. a conversation's ⋯ → Add to folder → a new folder ("Trips"), with it inside
//  2. another conversation → Add to folder → the existing folder; a third → a second new folder
//  3. move a conversation to another folder; close and open a folder
//  4. the folder's ⋯: rename, move up, pin it (into Pinned) and unpin it; a conversation's
//     "Remove from …"; pinning a conversation takes it out
//  5. delete a folder (sidebar-drag-test.mjs asks about its conversations)
//  6. a colour of your own for Personal tints the sidebar
//   pnpm --filter @w4/desktop build && node scripts/folders-test.mjs
// Requires Synapse, the API and the crew (Noa, at sign-up).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-folders");
const USER_DATA = join(HARNESS, "userdata-folders");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `folders.${stamp}@example.com`;
const MENU = "[role='menu']";

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "new-room:Paris trip",
  "sleep:300",
  "new-room:Lisbon trip",
  "sleep:300",
  "new-room:Family dinner",
  "sleep:1200",
  "folders",
  // 1. No folders yet: "Add to folder" goes straight to a new one.
  "click:Options for Paris trip",
  "sleep:300",
  "shot:01-menu",
  `click-in:${MENU}|Add to folder`,
  "wait:New folder",
  "type:Folder name=Trips",
  "sleep:300",
  "shot:02-new-folder",
  "dialog-click:Create folder",
  "wait:Added to Trips",
  "wait-folders:Trips=Paris trip",
  // 2. Into the existing folder, from the picker.
  "click:Options for Lisbon trip",
  `click-in:${MENU}|Add to folder`,
  `wait-el:${MENU}`,
  "sleep:300",
  "shot:03-folder-picker",
  `click-in:${MENU}|Trips`,
  "wait-folders:Trips=Lisbon trip+Paris trip",
  // A second folder, from the picker's "New folder…".
  "click:Options for Family dinner",
  `click-in:${MENU}|Add to folder`,
  `click-in:${MENU}|New folder…`,
  "type:Folder name=Family",
  "dialog-click:Create folder",
  "wait-folders:Trips=Lisbon trip+Paris trip | Family=Family dinner",
  "sleep:600",
  "shot:04-two-folders",
  // 3. Move one to the other folder.
  "click:Options for Paris trip",
  `click-in:${MENU}|Move to another folder`,
  `click-in:${MENU}|Family`,
  "wait:Added to Family",
  "wait-folders:Trips=Lisbon trip | Family=Family dinner+Paris trip",
  // Close Trips (on this device), then open it again.
  "click:Trips folder, open",
  "wait-folders:Trips(closed)= | Family=Family dinner+Paris trip",
  "sleep:400",
  "shot:05-trips-closed",
  "click:Trips folder, closed",
  "wait-folders:Trips=Lisbon trip | Family=Family dinner+Paris trip",
  // 4. Rename Family, move it up.
  "click:Options for the Family folder",
  "sleep:300",
  "shot:06-folder-menu",
  `click-in:${MENU}|Rename folder…`,
  "wait:Rename folder",
  "type:Folder name=Family & friends",
  "dialog-click:Save",
  "wait-folders:Trips=Lisbon trip | Family & friends=Family dinner+Paris trip",
  "click:Options for the Family & friends folder",
  `click-in:${MENU}|Move up`,
  "wait-folders:Family & friends=Family dinner+Paris trip | Trips=Lisbon trip",
  // Pin Trips: it goes into Pinned with its conversations; unpin it: back with the other folders.
  "click:Options for the Trips folder",
  `click-in:${MENU}|Pin to top`,
  "wait-folders:Trips(pinned)=Lisbon trip | Family & friends=Family dinner+Paris trip",
  "sleep:600",
  "shot:06b-folder-pinned",
  "click:Options for the Trips folder",
  "sleep:300",
  "shot:06c-pinned-folder-menu",
  `click-in:${MENU}|Unpin`,
  "wait-folders:Family & friends=Family dinner+Paris trip | Trips=Lisbon trip",
  // Out of a folder, back to Recent.
  "click:Options for Paris trip",
  `click-in:${MENU}|Remove from Family & friends`,
  "wait-folders:Family & friends=Family dinner | Trips=Lisbon trip",
  // Pinning takes it out of its folder (a conversation lives in one place).
  "click:Options for Lisbon trip",
  `click-in:${MENU}|Pin to top`,
  "wait-folders:Family & friends=Family dinner | Trips=",
  "sleep:600",
  "shot:07-pinned-out-empty-folder",
  // 5. Delete Trips (empty: nothing to ask about its conversations).
  "click:Options for the Trips folder",
  `click-in:${MENU}|Delete folder…`,
  "wait:It's empty.",
  "dialog-click:Delete folder",
  "wait-folders:Family & friends=Family dinner",
  "folder-data",
  "sleep:600",
  "shot:08-final",
  // 6. Personal's own colour tints the sidebar (its default colour keeps the plain look).
  "gone-el:aside[aria-label='Conversations'][style*='color-mix']",
  "context:Personal profile",
  `click-in:${MENU}|Edit Personal…`,
  "wait:Edit Personal",
  "dialog-click:#b07a3a",
  "dialog-click:Save",
  "wait-el:aside[aria-label='Conversations'][style*='color-mix']",
  // One line under Pinned; none between a closed folder and Recent.
  "click:Family & friends folder, open",
  "sleep:800",
  "shot:09-personal-coloured",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "folders.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `fold_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*→ (not found|timeout|no input|still there|failed|unknown)/i.test(line)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
console.log(`[folders] screenshots in ${OUT}`);
console.log(failed ? "[folders] FAILED" : "[folders] PASS");
process.exit(failed ? 1 : 0);
