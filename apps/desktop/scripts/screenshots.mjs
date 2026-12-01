// Screenshot harness: launches the built app (hidden window, real rendering),
// drives it through key screens and saves PNGs.
//   node scripts/screenshots.mjs           # reuse the harness account if it exists
//   node scripts/screenshots.mjs --fresh   # new account: sign-in + onboarding + seed
//   node scripts/screenshots.mjs --only shell   (signin | seed | shell)
// Requires Synapse, Mailpit, the API and (for agent replies) the agent gateway.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS, SHELL_STEPS } from "./harness-steps.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const STATE = join(HARNESS, "state.json");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots");
const USER_DATA = join(HARNESS, "userdata-main");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;

mkdirSync(HARNESS, { recursive: true });
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const fresh = args.includes("--fresh") || !state.me;
if (fresh) {
  state.me = `alex.${Date.now().toString(36)}@example.com`;
  rmSync(USER_DATA, { recursive: true, force: true });
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}

function run(cmd, argv, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, argv, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) if (/\[harness\]|\[seed\]|Error|error:/.test(line)) console.log(line);
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

function app(steps, name) {
  const script = join(HARNESS, `${name}.json`);
  writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", state.me))));
  return run(ELECTRON, ["."], { W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script });
}

if (fresh && (!only || only === "signin")) {
  console.log(`[harness] signing in ${state.me} through the UI`);
  await app(SIGNIN_STEPS, "signin");
}
if ((fresh && !only) || only === "seed") {
  await run("node", ["scripts/seed-demo.mjs", state.me]);
}
if (!only || only === "shell") await app(SHELL_STEPS, "shell");
console.log(`[harness] screenshots in ${OUT}`);
