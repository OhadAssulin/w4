#!/usr/bin/env node
// Restarts the crew (W4's own agents, in the separate w4-agents repo) so it runs
// the current @w4/agent-sdk, events and app-kit (it loads them from source).
// `pnpm run:dev` and `pnpm run:build_run` call it first, for now.
//   node scripts/restart-crew.mjs
// W4_AGENTS_DIR: where w4-agents is (default: next to this repo). No crew there: skipped.
//
// Two copies of an agent would share one Matrix device and crypto store (duplicate
// replies, a corrupted store), so the new crew only starts once the old one is gone.
// It never stops the app from starting: problems are printed, and it exits 0.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, openSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const ROOT = resolve(import.meta.dirname, "..");
const DIR = resolve(process.env.W4_AGENTS_DIR ?? join(ROOT, "../w4-agents"));
const LOG = "/tmp/w4-crew.log";

const say = (msg) => console.log(`[crew] ${msg}`);

/** This w4-agents' supervisor and agent processes. */
function crewProcesses() {
  const out = execFileSync("ps", ["-axww", "-o", "pid=,command="], { encoding: "utf8" });
  return out
    .split("\n")
    .map((line) => line.trim().match(/^(\d+)\s+(.*)$/))
    .filter((m) => m && Number(m[1]) !== process.pid && m[2].includes(DIR) && /src\/(supervisor|main)\.ts\b/.test(m[2]))
    .map((m) => ({ pid: Number(m[1]), agent: m[2].includes("src/main.ts") }));
}

function signal(pids, sig) {
  for (const pid of pids) {
    try {
      process.kill(pid, sig);
    } catch {
      // Already gone.
    }
  }
}

/** Waits until none of the crew is running; true if it got there in time. */
async function gone(ms) {
  for (const until = Date.now() + ms; Date.now() < until; await sleep(250)) if (!crewProcesses().length) return true;
  return !crewProcesses().length;
}

async function stopOld() {
  const running = crewProcesses();
  if (!running.length) return true;
  say(`stopping the running crew (${running.filter((p) => p.agent).length} agents)…`);
  // The supervisor stops its agents (it gives them 5 s).
  signal(running.filter((p) => !p.agent).map((p) => p.pid), "SIGTERM");
  if (await gone(10_000)) return true;
  signal(crewProcesses().map((p) => p.pid), "SIGTERM");
  if (await gone(10_000)) return true;
  say(`NOT restarted: these crew processes won't stop: ${crewProcesses().map((p) => p.pid).join(", ")}. Stop them, then run this again.`);
  return false;
}

/** The members the supervisor says it launched (null: it hasn't said yet). */
function launched() {
  const line = readFileSync(LOG, "utf8").split("\n").find((l) => l.includes("crew running"));
  return line ? (line.match(/members=(.*)$/)?.[1]?.split(", ") ?? []) : null;
}

async function startNew() {
  const out = openSync(LOG, "w");
  const child = spawn("pnpm", ["start"], { cwd: DIR, detached: true, stdio: ["ignore", out, out] });
  child.unref();
  for (const until = Date.now() + 30_000; Date.now() < until; await sleep(250)) {
    const members = launched();
    if (members) {
      await sleep(500);
      const agents = crewProcesses().filter((p) => p.agent).length;
      say(`running ${agents} of ${members.length} agents (${members.join(", ")}). Log: ${LOG}`);
      return;
    }
    if (child.exitCode !== null) break;
  }
  say(`didn't start; see ${LOG}:`);
  console.log(readFileSync(LOG, "utf8").split("\n").slice(-8).join("\n"));
}

if (!existsSync(join(DIR, "crew/package.json"))) {
  say(`no crew at ${DIR}: skipped`);
} else {
  try {
    if (await stopOld()) await startNew();
  } catch (err) {
    say(`couldn't restart: ${err instanceof Error ? err.message : String(err)}`);
  }
}
