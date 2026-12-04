// The crew, end to end in the real app: agents that run as their own
// processes (agents/crew, Claude Agent SDK) and that people add from the
// Agent Store.
//  - onboarding offers agents from the store; picking Noa opens a private chat and she says hello
//  - Noa answers with a shortlist app (her tools: web, sample price history, apps)
//  - the Agent Store lists the crew; Yael becomes the go-to agent from her details sheet
//   pnpm --filter @w4/desktop build && node scripts/crew-test.mjs
// Requires Synapse, the API, and the crew running (pnpm --filter @w4/crew register && pnpm --filter @w4/crew start).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-crew");
const USER_DATA = join(HARNESS, "userdata-crew");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `crew.${stamp}@example.com`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).flatMap((s) => {
  if (s.startsWith("{EMAIL_SIGNIN")) return ["click:Continue"];
  if (s === "wait:Meet your first agent") return [s, "sleep:1200", "click:Noa", "sleep:400", "shot:90-onboarding-agents"];
  return [s];
});

const steps = [
  ...onboarding,
  "room:Noa",
  "wait:Hi, I'm Noa",
  "sleep:800",
  "shot:91-noa-hello",
  "type:Message Noa…=Compare three espresso machines under $500 for a beginner. Put them in a shortlist app.",
  "key:Enter",
  "sent",
  "sleep:5000",
  "shot:92-noa-working",
  "wait:Open app",
  "sleep:4000",
  "shot:93-noa-shortlist",
  "go:store",
  "wait:Yael",
  "sleep:1200",
  "shot:94-store-crew",
  "go:agent=yael",
  "wait:Make my go-to agent",
  "sleep:600",
  "shot:95-yael-details",
  "click:Make my go-to agent",
  "wait:Hi, I'm Yael",
  "sleep:1000",
  "shot:96-yael-chat",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "crew-test.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `crew_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*(not found|timeout|no input|still there|failed)/i.test(line)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
console.log(`[crew-test] screenshots in ${OUT}`);
console.log(failed ? "[crew-test] FAILED" : "[crew-test] PASS");
process.exit(failed ? 1 : 0);
