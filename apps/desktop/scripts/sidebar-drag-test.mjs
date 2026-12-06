// Drag and drop in the sidebar, in the real app (the mouse):
//  1. a conversation onto a folder's name (into it); between two in a folder (it keeps
//     that order from then on); reorder inside the folder
//  2. into Pinned (its end, next to a pinned one); reorder Pinned; from a folder to Pinned;
//     from Pinned onto a folder; back to Recent
//  3. folders: into Pinned, next to another folder, back out of Pinned; "Sort by recent activity"
//  4. deleting a folder asks about its conversations: keep them (back to Recent), or delete them too
//   pnpm --filter @w4/desktop build && node scripts/sidebar-drag-test.mjs
// Requires Synapse, the API and the crew (Noa, at sign-up).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-sidebar-drag");
const USER_DATA = join(HARNESS, "userdata-sidebar-drag");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `drag.${stamp}@example.com`;
const MENU = "[role='menu']";
const folderFor = (room, folder, first) => [
  `click:Options for ${room}`,
  `click-in:${MENU}|Add to folder`,
  ...(first ? [] : [`click-in:${MENU}|New folder…`]),
  `type:Folder name=${folder}`,
  "dialog-click:Create folder",
  `wait:Added to ${folder}`,
];

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  ...["Paris trip", "Lisbon trip", "Rome trip", "Family dinner", "Book club"].flatMap((n) => [`new-room:${n}`, "sleep:300"]),
  "sleep:1000",
  ...folderFor("Paris trip", "Trips", true),
  ...folderFor("Family dinner", "Family", false),
  "wait-folders:Trips=Paris trip | Family=Family dinner",
  "wait-pinned:Noa",
  // 1. Onto a folder's name: into it (most recent first, as before).
  "drag:Lisbon trip=>folder:Trips",
  "wait-folders:Trips=Lisbon trip+Paris trip | Family=Family dinner",
  // Between two: right there, and the folder keeps the order you set (Rome is the newest).
  "drag-hold:Rome trip=>Paris trip:after",
  "sleep:300",
  "shot:00-dragging-into-place",
  "drag-release",
  "wait-folders:Trips=Lisbon trip+Paris trip+Rome trip | Family=Family dinner",
  "drag:Paris trip=>Lisbon trip:before",
  "wait-folders:Trips=Paris trip+Lisbon trip+Rome trip | Family=Family dinner",
  "sleep:500",
  "shot:01-folder-in-your-order",
  // 2. Pinned: its end; next to a pinned one; from a folder.
  "drag:Book club=>zone:pinned",
  "wait-pinned:Noa+Book club",
  "drag:Book club=>Noa:before",
  "wait-pinned:Book club+Noa",
  "drag:Paris trip=>Noa:after",
  "wait-pinned:Book club+Noa+Paris trip",
  "wait-folders:Trips=Lisbon trip+Rome trip | Family=Family dinner",
  // From Pinned onto a folder.
  "drag:Noa=>folder:Family",
  "wait-pinned:Book club+Paris trip",
  "wait-folders:Trips=Lisbon trip+Rome trip | Family=Family dinner+Noa",
  // Back to Recent (empty now: a "Drop here" place shows while dragging).
  "drag-hold:Lisbon trip=>zone:recent",
  "sleep:300",
  "shot:01b-dragging-back-to-recent",
  "drag-release",
  "wait-folders:Trips=Rome trip | Family=Family dinner+Noa",
  "sleep:500",
  "shot:02-pinned-and-folders",
  // 3. Folders: into Pinned, next to the other one, out again.
  "drag-hold:folder:Family=>zone:pinned",
  "sleep:300",
  "shot:02b-dragging-a-folder-to-pinned",
  "drag-release",
  "wait-folders:Family(pinned)=Family dinner+Noa | Trips=Rome trip",
  "drag:folder:Trips=>folder:Family:before",
  "wait-folders:Trips(pinned)=Rome trip | Family(pinned)=Family dinner+Noa",
  "sleep:500",
  "shot:03-folders-pinned",
  "drag:folder:Trips=>zone:recent",
  "wait-folders:Family(pinned)=Family dinner+Noa | Trips=Rome trip",
  // Trips keeps your order until you ask for the latest activity again.
  "click:Options for the Trips folder",
  `click-in:${MENU}|Sort by recent activity`,
  "drag:Lisbon trip=>folder:Trips",
  "wait-folders:Family(pinned)=Family dinner+Noa | Trips=Rome trip+Lisbon trip",
  // 4. Delete Trips, keeping its conversations: they go back to Recent.
  "click:Options for the Trips folder",
  `click-in:${MENU}|Delete folder…`,
  "wait:What should happen to its 2 conversations?",
  "sleep:400",
  "shot:04-delete-keep",
  "dialog-click:Delete folder",
  "wait-folders:Family(pinned)=Family dinner+Noa",
  "wait:Deleted Trips",
  // Delete Family and its conversations: you leave them.
  "click:Options for the Family folder",
  `click-in:${MENU}|Delete folder…`,
  "dialog-click:Delete them too",
  "sleep:400",
  "shot:05-delete-them-too",
  "dialog-click:Delete folder and 2 conversations",
  "wait:Deleted Family and its 2 conversations",
  "wait-no-room:Family dinner",
  "wait-no-room:Noa",
  "wait-folders:none",
  "wait-pinned:Book club+Paris trip",
  "sleep:600",
  "shot:06-final",
  "folder-data",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "sidebar-drag.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `drag_${stamp.slice(-5)}`))));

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
console.log(`[sidebar-drag] screenshots in ${OUT}`);
console.log(failed ? "[sidebar-drag] FAILED" : "[sidebar-drag] PASS");
process.exit(failed ? 1 : 0);
