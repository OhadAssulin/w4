// Forms, end to end in the real app, with the crew's Personality Guide (Maya):
//  - a fresh account adds Maya from the Agent Store and asks for the check-in
//  - the composer's history: ↑ brings the message back, ↓ gives the empty field back
//  - the check-in (app-kit's form template) is filled in: checkboxes, 1–5 scales, choices
//  - sent with "In this app": the answers go to Maya (w4_submit), the result shows in the app
//  - "Change answers", "As a message in the chat": the result is a message, and the app says so
// Saves maya-questions and maya-result for her store listing in the crew's screenshots
// folder (W4_CREW_SCREENSHOTS, or ../w4-agents/crew/screenshots next to this repo).
//   pnpm --filter @w4/desktop build && node scripts/forms-test.mjs
// Requires Synapse, the API and the crew running, with Maya registered (`pnpm register maya`).
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-forms");
const CREW_SHOTS = process.env.W4_CREW_SCREENSHOTS ?? join(ROOT, "../../../w4-agents/crew/screenshots");
const USER_DATA = join(HARNESS, "userdata-forms");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `forms.${stamp}@example.com`;
const COMPOSER = "Message Maya…";
const ASK = "Give me the personality check-in";

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));

const fill = [
  "app-press:Curious",
  "app-press:Organised",
  "app-press:Calm under pressure",
  "app-press:Reliable",
  "app-press:Try somewhere",
  "app-press:4@New ideas and unfamiliar",
  "app-press:5@I finish what I start",
  "app-press:2@Being around lots of people",
  "app-press:3@I put other people",
  "app-press:2@Small setbacks",
  "app-press:I talk it through",
  "app-press:Ideas@What do people come to you for",
  "app-press:An honest opinion",
];

const steps = [
  ...onboarding,
  "go:agent=maya",
  "wait:Personality Guide",
  "sleep:800",
  "shot:01-maya-details",
  "dialog-click:Open Maya",
  "wait:Hi, I'm Maya",
  "sleep:1200",
  // The composer's history: what you sent comes back with ↑, and ↓ past it gives the field back.
  `type:${COMPOSER}=${ASK}`,
  "key:Enter",
  "sent",
  "key:ArrowUp",
  `wait-value:${COMPOSER}=${ASK}`,
  "key:ArrowDown",
  `wait-value:${COMPOSER}=`,
  // The check-in: posted in the side panel.
  "wait:Open app",
  "app-wait:A few questions about you",
  "sleep:1500",
  "shot:02-check-in",
  ...fill,
  "sleep:800",
  "shot:maya-questions@main",
  "app-press:Send my answers",
  "app-wait:You sent your answers",
  "shot:03-sent",
  // "In this app" (the default): the result shows in the app.
  "app-wait:Your personality",
  "sleep:2500",
  "gone-el:[data-typing]",
  "sleep:1500",
  "shot:maya-result@main",
  // Again, with the result as a message in the chat.
  "app-press:Change answers",
  "app-press:As a message in the chat",
  "app-press:Send my answers",
  "app-wait:You sent your answers",
  "app-wait:The answer is in the chat",
  "wait:Openness",
  "sleep:2500",
  "gone-el:[data-typing]",
  "sleep:1500",
  "shot:04-result-in-chat@main",
  "layout:chat",
  "sleep:1200",
  "scroll-bottom",
  "shot:05-chat",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const script = join(HARNESS, "forms-test.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `forms_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*(not found|timeout|not in the app|still there|failed)/i.test(line)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});

// Maya's store screenshots go to the crew's own repo, if it's next to this one.
if (!failed && existsSync(dirname(CREW_SHOTS))) {
  mkdirSync(CREW_SHOTS, { recursive: true });
  for (const name of ["maya-questions", "maya-result"]) {
    const file = join(OUT, `${name}.png`);
    if (existsSync(file)) copyFileSync(file, join(CREW_SHOTS, `${name}.png`));
  }
  console.log(`[forms-test] store screenshots copied to ${CREW_SHOTS}`);
}
console.log(`[forms-test] screenshots in ${OUT}`);
console.log(failed ? "[forms-test] FAILED" : "[forms-test] PASS");
process.exit(failed ? 1 : 0);
