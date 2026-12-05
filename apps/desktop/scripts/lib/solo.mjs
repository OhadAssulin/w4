// Runs the real desktop app once, as one person, through harness steps (see
// src/renderer/src/harness/steps.ts); prints each step and resolves with whether
// any failed. `userData`: a folder that stays between runs (the same device).
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "../electron-env.mjs";

const ROOT = join(import.meta.dirname, "../..");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const FAILED = /^(not found|timeout|no input|still there|failed|unknown step|no room|phase is|error:|no website area)/i;

export function runSolo({ name, steps, out, userData, tag = name, env = {} }) {
  mkdirSync(out, { recursive: true });
  mkdirSync(userData, { recursive: true });
  const script = join(out, `${name}.json`);
  writeFileSync(script, JSON.stringify(steps));
  let failed = false;
  const lines = [];
  return new Promise((resolve) => {
    const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: out, W4_USER_DATA: userData, W4_HARNESS_SCRIPT: script, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
        console.log(`${tag} ${line.slice(0, 300)}`);
        lines.push(line);
        const result = line.includes("[harness]") ? (line.split(" → ")[1] ?? "") : "";
        if (FAILED.test(result) || /\[harness\] (failed|error)/i.test(line)) failed = true;
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => resolve({ failed: failed || code !== 0, lines }));
  });
}
