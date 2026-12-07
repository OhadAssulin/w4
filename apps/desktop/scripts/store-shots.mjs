// Store screenshots for the crew, captured from the real app: a fresh
// account opens each agent from the Agent Store (paying for the paid ones at
// checkout), asks for something it's good at, and the conversation and the
// app it builds are saved to the crew's screenshots folder (W4_CREW_SCREENSHOTS, or
// ../w4-agents/crew/screenshots next to this repo) for its `register`.
//   pnpm --filter @w4/desktop build && node scripts/store-shots.mjs [noa yael …]
// Requires Synapse, the API and the crew running (`pnpm start` in its repo).
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = join(HARNESS, "store-shots");
const CREW_SHOTS = process.env.W4_CREW_SCREENSHOTS ?? join(ROOT, "../../../w4-agents/crew/screenshots");
const USER_DATA = join(HARNESS, "userdata-store-shots");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `shots.${stamp}@example.com`;

/** id, name, personal (lives in a DM), what checkout says, the prompt, the shots to keep. */
const AGENTS = [
  { id: "noa", name: "Noa", personal: true, prompt: "Compare three espresso machines under $500 for a beginner. Put them in a shortlist app.", app: "noa-shortlist", chat: "noa-chat" },
  { id: "yael", name: "Yael", prompt: "Run a quick vote for Friday dinner with the team: sushi, tacos or pizza. Make it a poll app.", app: "yael-vote", chat: "yael-chat" },
  { id: "dana", name: "Dana", checkout: "Start free trial", prompt: "Review this freelance contract: 'Payment within 90 days of invoice. Client owns all IP, including my pre-existing tools. Either party may terminate with 7 days notice; unpaid work is forfeited.' Put the review in an app, clause by clause.", app: "dana-review" },
  { id: "tamar", name: "Tamar", checkout: "Start free trial", prompt: "Give me this week's quantum computing briefing as an app: three developments, why they matter, what to watch.", app: "tamar-briefing" },
  { id: "omer", name: "Omer", personal: true, prompt: "Plan my week in an app: three workouts, deep work every morning, dinner with friends on Thursday.", app: "omer-week" },
  { id: "shira", name: "Shira", checkout: "Add · $1.50 per negotiation", prompt: "Find noise-cancelling headphones under $200 and compare the best offers in an app.", app: "shira-deal" },
  { id: "itai", name: "Itai", prompt: "Track these in an app: launch moved to March (owner Maya), budget approved (Ben), hire a designer (Alex, by Friday).", app: "itai-tracker" },
];
const wanted = process.argv.slice(2);

function agentSteps(a) {
  const composer = a.personal ? `Message ${a.name}…` : "Message everyone…";
  return [
    `go:agent=${a.id}`,
    `wait:${a.name}`,
    "sleep:800",
    `shot:details-${a.id}`,
    `dialog-click:${a.personal ? `Open ${a.name}` : "Start a conversation"}`,
    ...(a.checkout ? [`wait:Get ${a.name}`, "sleep:600", `shot:checkout-${a.id}`, `dialog-click:${a.checkout}`] : []),
    `wait:I'm ${a.name}`,
    "sleep:1500",
    // Group-style rooms: let it follow along instead of @mentioning it.
    ...(a.personal ? [] : ["permissions", "click:Follows along", "sleep:1200", "escape"]),
    `type:${composer}=${a.prompt}`,
    "key:Enter",
    "sent",
    "wait:Open app",
    "wait:Open app",
    // Let the agent finish its reply (the typing bubble goes away), then settle.
    "sleep:3000",
    "gone-el:[data-typing]",
    "gone-el:[data-typing]",
    "sleep:4000",
    `shot:${a.app}@main`,
    ...(a.chat ? ["layout:chat", "sleep:1200", "scroll-bottom", `shot:${a.chat}@main`] : []),
  ];
}

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [...onboarding, "go:store", "wait:Dana", "sleep:1500", "shot:store-grid", ...AGENTS.filter((a) => !wanted.length || wanted.includes(a.id)).flatMap(agentSteps), "go:mine", "sleep:1500", "shot:my-agents", "state"];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const script = join(HARNESS, "store-shots.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `shots_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], {
    cwd: ROOT,
    env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script },
    stdio: ["ignore", "pipe", "pipe"],
  });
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

// The crew's screenshots folder is in its own repo: copied there only if it's here.
const crewHere = existsSync(dirname(CREW_SHOTS));
if (crewHere) {
  mkdirSync(CREW_SHOTS, { recursive: true });
  for (const a of AGENTS) {
    for (const name of [a.app, a.chat].filter(Boolean)) {
      const file = join(OUT, `${name}.png`);
      if (existsSync(file)) copyFileSync(file, join(CREW_SHOTS, `${name}.png`));
    }
  }
}
console.log(`[store-shots] UI screenshots in ${OUT}${crewHere ? `; store screenshots copied to ${CREW_SHOTS}` : " (no crew folder to copy them to)"}`);
console.log(failed ? "[store-shots] something didn't go as planned (see above)" : "[store-shots] done");
process.exit(failed ? 1 : 0);
