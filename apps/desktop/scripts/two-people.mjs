#!/usr/bin/env node
// Two real Web4 apps at once, each a different person, talking to each other.
//   Ben  connects through the public address (like a friend's computer).
//   Ava  connects to this computer (localhost).
// Ava finds Ben by handle and adds him; Ben accepts, opens the encrypted DM and
// says hi; Ava reads it and replies; Ben reads the reply. Screenshots of both.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/two-people.mjs http://192.168.1.20:8080
//
// Needs the stack, API and gateway running, and EMAIL_SIGNIN=direct.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/two-people");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const PUBLIC = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https?:\/\//.test(PUBLIC)) {
  console.error("usage: node apps/desktop/scripts/two-people.mjs <public server url>");
  process.exit(2);
}

const s = Date.now().toString(36).slice(-5);
const ava = { key: "ava", name: "Ava Stone", handle: `ava_${s}`, email: `ava.${s}@example.com`, server: null };
const ben = { key: "ben", name: "Ben Okafor", handle: `ben_${s}`, email: `ben.${s}@example.com`, server: PUBLIC };
const hello = `Hi Ava, it's Ben on the other computer (${s})`;
const reply = `Hey Ben! Got it, encrypted and all (${s})`;

const signUp = (p) => [
  "ready",
  "click:Continue with email",
  `type:Email address=${p.email}`,
  "click:Continue",
  "phase:onboarding",
  `type:Maya Roth=${p.name}`,
  `type:maya=${p.handle}`,
  "sleep:1200",
  "click:Continue",
  "wait:I saved my recovery key",
  "click:I saved my recovery key",
  "click:Continue",
  "wait:Say hi to Scout",
  "click:Say hi to Scout",
  "wait:Better with your people.",
  "click:Done",
  "phase:ready",
  "sleep:1500",
];

const benSteps = [
  ...signUp(ben),
  "go:people",
  "wait:Requests (1)",
  "shot:ben-1-request",
  "click:Accept",
  "sleep:1500",
  "click:Message",
  `type:Message ${ava.name}…=${hello}`,
  "key:Enter",
  "sent",
  `wait:${reply}`,
  "sleep:1000",
  "shot:ben-2-conversation",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  "go:people",
  `type:Search people=${ben.handle}`,
  "click:Add",
  "sleep:800",
  "shot:ava-1-request-sent",
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  `wait:${hello}`,
  `type:Message ${ben.name}…=${reply}`,
  "key:Enter",
  "sent",
  "sleep:2500",
  "shot:ava-2-conversation",
  "state",
];

function launch(person, steps, onLine) {
  const dir = join(OUT, person.key);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "userdata"), { recursive: true });
  if (person.server) writeFileSync(join(dir, "userdata/server.json"), JSON.stringify({ url: person.server }));
  writeFileSync(join(dir, "steps.json"), JSON.stringify(steps));
  const env = { ...process.env, W4_SCREENSHOT: OUT, W4_USER_DATA: join(dir, "userdata"), W4_HARNESS_SCRIPT: join(dir, "steps.json") };
  delete env.W4_API_URL;
  delete env.W4_HOMESERVER_URL;
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const tag = person.key.padEnd(3);
  const failures = [];
  const read = (d) => {
    for (const line of d.toString().split("\n")) {
      if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
      console.log(`${tag} ${line}`);
      if (/→ (not found|no input|timeout|no room|phase is|messages still)/.test(line)) failures.push(line);
      onLine?.(line);
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  return new Promise((resolve) => child.on("exit", () => resolve(failures)));
}

console.log(`Ben (${PUBLIC}) and Ava (localhost) — handles @${ben.handle}, @${ava.handle}`);
let startAva;
const benReady = new Promise((r) => (startAva = r));
const benDone = launch(ben, benSteps, (line) => line.includes("phase:ready → ok") && startAva());
await benReady;
const avaDone = launch(ava, avaSteps);
const failures = [...(await benDone), ...(await avaDone)];
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `BOTH SIDES TALKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
