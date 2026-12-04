// "Convert to inline UI", in the real app:
//  1. Haring answers in text (a list of the newest Hugging Face papers)
//  2. "…" on that message → "Convert to inline UI" (offered: he registered convert_to_ui)
//  3. he builds a UI for it, and it takes the message's place: the text is gone, the UI is there
//   pnpm --filter @w4/desktop build && node scripts/convert-ui-test.mjs
// Requires Synapse, the API, the crew (with FINAL_ART_API_KEY in .env) and Final Art on :4400.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-convert-ui");
const USER_DATA = join(HARNESS, "userdata-convert-ui");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `convert.${stamp}@example.com`;

const INLINE = "[aria-label='Open in the side panel']";

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const ask = (text) => [`type:Message everyone…=${text}`, "key:Enter", "sent", "sleep:3000", "gone-el:[data-typing]", "sleep:2500"];
const steps = [
  ...onboarding,
  "go:agent=haring",
  "wait:Your guide to Final Art",
  "dialog-click:Start a conversation",
  "wait:I'm Haring",
  "sleep:1500",
  "permissions",
  "click:Follows along",
  "sleep:1000",
  "escape",
  ...ask("In text please, no app: list the 3 newest Hugging Face papers, one line each with their upvotes."),
  `wait-count:${INLINE}=0`,
  "shot:01-text-answer",
  // The answer is the last message: its "…" menu.
  "click-in:[data-event]|More actions",
  "shot:02-menu",
  "click:Convert to inline UI",
  "wait:is turning this into a UI",
  "shot:03-converting",
  `wait-count:${INLINE}=1`,
  "gone-el:[data-typing]",
  "sleep:5000",
  "shot:04-converted",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "convert-ui.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `conv_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      // Judge each step by its result (after "→"), not by the words in the step itself.
      const result = line.includes("[harness]") ? (line.split(" → ")[1] ?? "") : "";
      if (/not found|timeout|no input|still there|failed|no app frame|no view|no item button/i.test(result)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
console.log(`[convert-ui] screenshots in ${OUT}`);
console.log(failed ? "[convert-ui] FAILED" : "[convert-ui] PASS");
process.exit(failed ? 1 : 0);
