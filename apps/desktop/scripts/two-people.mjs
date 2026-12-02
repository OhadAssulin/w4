#!/usr/bin/env node
// Two real Web4 apps at once, each a different person, talking to each other.
//   Ben  connects through the public address (like a friend's computer).
//   Ava  connects to this computer (localhost).
// Ava finds Ben by handle and adds him; Ben accepts, opens the encrypted DM and
// says hi; Ava reads it and replies; Ben reads the reply. Screenshots of both.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/two-people.mjs http://192.168.1.20:8080
//   node apps/desktop/scripts/two-people.mjs http://192.168.1.20:8080 --watch
//     --watch: windows on screen side by side, a slower chat, and both stay
//     open afterwards so you can keep typing in either one.
//
// Needs the stack, API and gateway running, and EMAIL_SIGNIN=direct.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/two-people");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const PUBLIC = (process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "").replace(/\/+$/, "");
const WATCH = process.argv.includes("--watch");
if (!/^https?:\/\//.test(PUBLIC)) {
  console.error("usage: node apps/desktop/scripts/two-people.mjs <public server url>");
  process.exit(2);
}

const s = Date.now().toString(36).slice(-5);
const ava = { key: "ava", name: "Ava Stone", handle: `ava_${s}`, email: `ava.${s}@example.com`, server: null };
const ben = { key: "ben", name: "Ben Okafor", handle: `ben_${s}`, email: `ben.${s}@example.com`, server: PUBLIC };
const hello = `Hi Ava, it's Ben on the other computer (${s})`;
const reply = `Hey Ben! Got it, encrypted and all (${s})`;
// Watch mode: a short back-and-forth after the first exchange, paced for a human.
const chat = WATCH
  ? [
      ["ben", "Want to grab lunch on Friday?"],
      ["ava", "Sure! 12:30 works for me 🍜"],
      ["ben", "Great, I'll ask Scout to find a place."],
      ["ava", "Perfect, see you then 👋"],
    ]
  : [];
const pace = WATCH ? ["sleep:2500"] : [];

/** Steps for `who` in the watch-mode chat: wait for the other side's line, then answer. */
function chatSteps(who, other) {
  const out = [];
  for (const [speaker, text] of chat) {
    if (speaker === who) out.push(...pace, `type:Message ${other.name}…=${text}`, "key:Enter", "sent");
    else out.push(`wait:${text}`);
  }
  return out;
}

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
  "click:Done", // waits for the button; the step's heading is hidden on narrow windows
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
  ...pace,
  `type:Message ${ava.name}…=${hello}`,
  "key:Enter",
  "sent",
  `wait:${reply}`,
  ...chatSteps("ben", ava),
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
  ...pace,
  `type:Message ${ben.name}…=${reply}`,
  "key:Enter",
  "sent",
  ...chatSteps("ava", ben),
  "sleep:2500",
  "shot:ava-2-conversation",
  "state",
];

const onDone = new Map();

function launch(person, steps, onLine) {
  const dir = join(OUT, person.key);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "userdata"), { recursive: true });
  if (person.server) writeFileSync(join(dir, "userdata/server.json"), JSON.stringify({ url: person.server }));
  writeFileSync(join(dir, "steps.json"), JSON.stringify(steps));
  const env = { ...process.env, W4_SCREENSHOT: OUT, W4_USER_DATA: join(dir, "userdata"), W4_HARNESS_SCRIPT: join(dir, "steps.json") };
  if (WATCH) Object.assign(env, { W4_HARNESS_SIDE: person.key === "ben" ? "right" : "left", W4_HARNESS_KEEP_OPEN: "1" });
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
      if (line.includes("[harness] state →")) onDone.get(person.key)?.();
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  // In watch mode the windows stay open: report once the script's last step ("state") has run.
  return new Promise((resolve) => {
    child.on("exit", () => resolve(failures));
    if (WATCH) onDone.set(person.key, () => resolve(failures));
  });
}

console.log(`Ben (${PUBLIC}) and Ava (localhost) — handles @${ben.handle}, @${ava.handle}`);
let startAva;
const benReady = new Promise((r) => (startAva = r));
const benDone = launch(ben, benSteps, (line) => line.includes("phase:ready → ok") && startAva());
await benReady;
const avaDone = launch(ava, avaSteps);
const failures = [...(await benDone), ...(await avaDone)];
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `BOTH SIDES TALKED. Screenshots in ${OUT}`);
if (WATCH) console.log("Both windows stay open — keep chatting in either one. Quit them with ⌘Q.");
else process.exit(failures.length ? 1 : 0);
