// Editing a profile, in the real app, with every control in the editor: from Home
// (the whole screen is a window drag region there, which used to swallow the
// editor's clicks), from the profile's right-click menu, and from the undocked
// sidebar. The harness refuses clicks the real window wouldn't deliver (a point
// in a drag region), so a control that looks fine but is dead fails here.
//  1. New profile: name, emoji, colour, Create
//  2. Edit it from its label (on Home): rename, another emoji and colour, Save;
//     reopen: Cancel, and the Close button
//  3. Edit from its right-click menu; Delete
//  4. Undocked sidebar: the profile label and the switcher still work over a conversation
//   pnpm --filter @w4/desktop build && node scripts/profile-edit-test.mjs
// Requires Synapse, the API and the crew.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "./electron-env.mjs";
import { SIGNIN_STEPS } from "./harness-steps.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-profile-edit");
const USER_DATA = join(HARNESS, "userdata-profile-edit");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `profiles.${stamp}@example.com`;
const DIALOG = "[role='dialog']";
const checked = (group, label) => `wait-el:${DIALOG} [role='radiogroup'][aria-label='${group}'] [aria-label='${label}'][aria-checked='true']`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "go:home",
  "sleep:1200",
  // 1. A new profile, from Home.
  "click:New profile",
  "wait:Like a space in Arc",
  "type:Side project=Side project",
  "click:🎨",
  checked("Emoji", "🎨"),
  "click:#4f8f6a",
  checked("Colour", "#4f8f6a"),
  "shot:01-new-profile",
  "dialog-click:Create profile",
  "wait:Side project is ready",
  `gone-el:${DIALOG}`,
  // 2. Edit it from its label, on Home: every control in the editor answers.
  "go:home",
  "sleep:800",
  "click:Side project",
  "wait:Edit Side project",
  "type:Side project=Side quest",
  "click:🧪",
  checked("Emoji", "🧪"),
  "click:#a3557f",
  checked("Colour", "#a3557f"),
  "shot:02-editing",
  "dialog-click:Save",
  "wait:Side quest saved",
  `gone-el:${DIALOG}`,
  "wait-el:[aria-label='Side quest profile']",
  "sleep:600",
  "shot:03-saved",
  "click:Side quest",
  "wait:Edit Side quest",
  "dialog-click:Cancel",
  `gone-el:${DIALOG}`,
  "click:Side quest",
  "wait:Edit Side quest",
  "dialog-click:Close",
  `gone-el:${DIALOG}`,
  // 3. From its right-click menu, and Delete.
  "context:Side quest profile",
  "click:Edit Side quest…",
  "wait:Edit Side quest",
  "confirm:yes",
  "dialog-click:Delete",
  `gone-el:${DIALOG}`,
  "gone-el:[aria-label='Side quest profile']",
  "sleep:600",
  "shot:04-deleted",
  // 4. Undocked: over a conversation, the sidebar's profile controls still answer.
  "room:Noa",
  "wait:Hi, I'm Noa",
  "click:Hide the sidebar: it slides out at the left edge (⌘\\)",
  "sleep:800",
  "mouse:3,420",
  "wait-el:[aria-label='Sidebar (undocked)'][data-open]",
  "sleep:500",
  "click-in:[aria-label='Sidebar (undocked)']|Personal",
  "wait:Edit Personal",
  "shot:05-edit-from-undocked",
  "dialog-click:Cancel",
  `gone-el:${DIALOG}`,
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "profile-edit.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `prof_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      const result = line.includes("[harness]") ? (line.split(" → ")[1] ?? "") : "";
      if (/^(not found|timeout|no input|still there|failed|unknown step)/i.test(result) || /\[harness\] (failed|error)/i.test(line)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
console.log(`[profile-edit] screenshots in ${OUT}`);
console.log(failed ? "[profile-edit] FAILED" : "[profile-edit] PASS");
process.exit(failed ? 1 : 0);
