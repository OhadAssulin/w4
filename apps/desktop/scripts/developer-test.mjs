// The builder's side, in the real app: register an agent from the Developer
// tab with a subscription price, a free trial and a setting people fill in,
// then check the listing the API serves.
//   pnpm --filter @w4/desktop build && node scripts/developer-test.mjs
// Requires Synapse and the API.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-developer");
const USER_DATA = join(HARNESS, "userdata-developer");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const API = process.env.W4_API_URL ?? "http://localhost:8787";
const stamp = Date.now().toString(36);
const me = `builder.${stamp}@example.com`;
const name = `Atlas ${stamp}`;
const id = `atlas-${stamp}`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "go:developer",
  "wait:Build an agent",
  `type:Atlas=${name}`,
  "type:Plans thoughtful trips from saved places and budgets.=Plans trips around your budget",
  "click:Subscription",
  "type:8=6",
  "type:7=5",
  "click:Add a setting",
  "type:Home city=Home city",
  "click:Add a setting",
  "sleep:300",
  "shot:01-developer-form@main",
  "click:Register agent",
  // The second setting has no label: the form says so instead of registering.
  "wait:Every setting needs a label",
  "click:Remove setting",
  "click:Register agent",
  `wait:${name} is registered`,
  "sleep:600",
  "shot:02-registered@main",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "developer-test.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `builder_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*(not found|timeout|no input|failed)/i.test(line)) failed = true;
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});

const listing = await fetch(`${API}/agents/${id}`).then((r) => r.json());
const ok =
  listing.pricing?.type === "subscription" && listing.pricing.amount === 600 && listing.pricing.trialDays === 5 && listing.pricing.label === "$6/month" &&
  listing.config?.length === 1 && listing.config[0].key === "home_city" && listing.config[0].label === "Home city";
console.log(`[developer] listing: ${JSON.stringify({ pricing: listing.pricing, config: listing.config })}`);
if (!ok) failed = true;
console.log(failed ? "[developer] FAILED" : "[developer] PASS");
process.exit(failed ? 1 : 0);
