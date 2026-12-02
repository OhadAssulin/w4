#!/usr/bin/env node
// Runs the LiveKit media server (pnpm dev:livekit) and restarts it whenever this
// machine's network addresses change: LiveKit only offers the addresses it saw at
// startup, so after moving to another Wi-Fi calls would connect but carry no media.
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { join } from "node:path";

const CONFIG = join(import.meta.dirname, "../infra/data/livekit.yaml");
const CHECK_MS = 5_000;

const addresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => a.address)
    .sort()
    .join(",");

let child = null;
let current = addresses();
let stopping = false;

function start() {
  console.log(`[livekit-dev] starting LiveKit for ${current || "no network"}`);
  child = spawn("livekit-server", ["--config", CONFIG], { stdio: "inherit" });
  child.on("error", (err) => {
    console.error(`[livekit-dev] couldn't start livekit-server (${err.message}). Install it with: brew install livekit`);
    process.exit(1);
  });
  child.on("exit", (code) => {
    child = null;
    if (!stopping && code !== null && code !== 0) setTimeout(start, 2_000);
  });
}

function restart() {
  if (!child) return start();
  child.once("exit", () => setTimeout(start, 300));
  child.kill("SIGTERM");
}

setInterval(() => {
  const now = addresses();
  if (now === current) return;
  console.log(`[livekit-dev] network changed (${current} → ${now}); restarting LiveKit`);
  current = now;
  restart();
}, CHECK_MS);

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    stopping = true;
    child?.kill("SIGTERM");
    process.exit(0);
  });
}
start();
