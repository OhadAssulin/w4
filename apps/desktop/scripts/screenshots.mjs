// Screenshot harness: launches the built app (hidden window, real rendering),
// drives it through key screens and saves PNGs.
//   node scripts/screenshots.mjs           # reuse the harness account if it exists
//   node scripts/screenshots.mjs --fresh   # new account: sign-in + onboarding + seed
//   node scripts/screenshots.mjs --only shell   (signin | seed | shell)
// Requires Synapse, Mailpit, the API and (for agent replies) the agent gateway.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { emailSignIn, NEW_DEVICE_STEPS, SIGNIN_STEPS, SHELL_STEPS } from "./harness-steps.mjs";
import { rememberIdentity } from "./lib/identities.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const STATE = join(HARNESS, "state.json");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots");
const USER_DATA = join(HARNESS, "userdata-main");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;

const API = process.env.W4_API_URL ?? "http://localhost:8787";
const emailDirect = await fetch(`${API}/auth/providers`)
  .then((r) => r.json())
  .then((p) => Boolean(p.emailDirect))
  .catch(() => false);

mkdirSync(HARNESS, { recursive: true });
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const fresh = args.includes("--fresh") || !state.me;
if (fresh) {
  const stamp = Date.now().toString(36);
  state.me = `alex.${stamp}@example.com`;
  state.handle = `alex_${stamp.slice(-5)}`;
  rmSync(USER_DATA, { recursive: true, force: true });
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}

function run(cmd, argv, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, argv, { cwd: ROOT, env: { ...electronEnv(), ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (/\[harness\]|\[seed\]|\[renderer:error\]|\[w4\]|Error|error:/.test(line)) console.log(line);
        const key = line.match(/\[harness\] read-recovery-key → KEY:([A-Za-z0-9 ]+)/)?.[1];
        if (key) {
          state.recoveryKey = key.trim();
          writeFileSync(STATE, JSON.stringify(state, null, 2));
        }
        const userId = line.match(/\[harness\] state → (\{.*\})/)?.[1];
        if (userId) {
          const parsed = JSON.parse(userId);
          if (parsed.userId && state.me) rememberIdentity(state.me, parsed.userId);
        }
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

function app(steps, name, userData = USER_DATA) {
  const script = join(HARNESS, `${name}.json`);
  const expanded = steps.flatMap((s) => (s.startsWith("{EMAIL_SIGNIN") ? emailSignIn(emailDirect, s.includes(":shot")) : [s]));
  writeFileSync(script, JSON.stringify(expanded.map((s) => s.replaceAll("{ME}", state.me).replaceAll("{HANDLE}", state.handle ?? "alex").replaceAll("{KEY}", state.recoveryKey ?? ""))));
  return run(ELECTRON, ["."], { W4_SCREENSHOT: OUT, W4_USER_DATA: userData, W4_HARNESS_SCRIPT: script });
}

if (fresh && (!only || only === "signin")) {
  console.log(`[harness] signing in ${state.me} through the UI`);
  await app(SIGNIN_STEPS, "signin");
}
if ((fresh && !only) || only === "seed") {
  await run("node", ["scripts/seed-demo.mjs", state.me]);
}
if (!only || only === "shell") await app(SHELL_STEPS, "shell");
if ((!only && state.recoveryKey) || only === "newdevice") {
  const second = join(HARNESS, "userdata-second");
  rmSync(second, { recursive: true, force: true });
  console.log("[harness] signing in on a second device");
  await app(NEW_DEVICE_STEPS, "newdevice", second);
}
console.log(`[harness] screenshots in ${OUT}`);
