// Your agents: you name them, and everyone sees whose they are. In the real app:
//  1. the store lists the Artist (a type); you name yours "Leo", male, another look
//  2. the conversation starts with "Hi, I'm Leo"
//  3. his profile: an Artist agent, yours, male, the conversations he's in and how
//  4. renaming him to Haring renames him there (and the conversation named after him)
//   pnpm --filter @w4/desktop build && node scripts/persona-test.mjs
// Requires Synapse, the API and the crew.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "./electron-env.mjs";
import { SIGNIN_STEPS } from "./harness-steps.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-persona");
const USER_DATA = join(HARNESS, "userdata-persona");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `persona.${stamp}@example.com`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  // 1. Name your Artist.
  "go:agent=haring",
  "wait:Name your Artist",
  "type:Name for your Artist=Leo",
  "click:Male",
  "click:Show Another look",
  "sleep:600",
  "shot:01-name-your-artist",
  "dialog-click:Start a conversation",
  // 2. He introduces himself by the name you gave him.
  "wait:I'm Leo",
  "sleep:1500",
  "shot:02-hi-im-leo",
  // 3. His profile.
  "click:Leo: members and details",
  "click:Leo's profile",
  "wait:Artist agent",
  "wait:Owner",
  "wait:Male",
  "wait:In these conversations",
  "wait:Yours here",
  "sleep:800",
  "shot:03-leo-profile",
  // 4. Rename him: it shows where he's yours.
  "click:Name, picture & permissions",
  "wait:Your Artist: name, gender and picture",
  "type:Name for your Artist=Haring",
  "click:Save",
  "wait:Saved.",
  "sleep:6000",
  "room:Haring",
  "wait-el:[aria-label='Haring: members and details']",
  "sleep:1500",
  "shot:04-renamed-haring",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "persona.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `pers_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      const result = line.includes("[harness]") ? (line.split(" → ")[1] ?? "") : "";
      if (/^(not found|timeout|no input|still there|failed)/i.test(result)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
console.log(`[persona] screenshots in ${OUT}`);
console.log(failed ? "[persona] FAILED" : "[persona] PASS");
process.exit(failed ? 1 : 0);
