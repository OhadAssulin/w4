// One session per conversation, in the real app (the crew log shows session=continued):
//  1. "show me the latest tweets": Haring posts the X feed view
//  2. a plain question in between, answered in text
//  3. "show the last 5 Hugging Face articles": a new view (not a text list that points "above")
//  4. he remembers the conversation: asked what he showed, he names both views
//   pnpm --filter @w4/desktop build && node scripts/haring-session-test.mjs
// Requires Synapse, the API, the crew (with FINAL_ART_API_KEY in .env) and Final Art on :4400.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-haring-session");
const USER_DATA = join(HARNESS, "userdata-haring-session");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `hsession.${stamp}@example.com`;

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
  ...ask("Show me the latest 5 tweets."),
  `wait-count:${INLINE}=1`,
  "shot:01-tweets",
  ...ask("Which handler posted the most of those? Just the name."),
  "shot:02-text-answer",
  ...ask("can you show the last 5 hugging face articles?"),
  `wait-count:${INLINE}=2`,
  "shot:03-papers-view",
  ...ask("What have you shown me so far in this conversation? One line."),
  "shot:04-remembers",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "haring-session.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `hses_${stamp.slice(-5)}`))));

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
console.log(`[haring-session] screenshots in ${OUT}`);
console.log(failed ? "[haring-session] FAILED" : "[haring-session] PASS");
process.exit(failed ? 1 : 0);
