// "My agents", end to end in the real app, with the crew running:
//  1. a fresh account signs up (onboarding adds Noa) and becomes friends with Maya
//  2. it adds Yael, fills in her settings, and lets her contact Maya and the Noa agent
//  3. asked in chat, Yael reaches out: a new conversation with Maya and Noa, for us
//  4. "Open W4 as Yael" shows that conversation from Yael's side, read-only
//   pnpm --filter @w4/desktop build && node scripts/my-agents-test.mjs
// Requires Synapse (with infra/synapse/modules), the API and the crew running (`pnpm start` in its repo).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-my-agents");
const USER_DATA = join(HARNESS, "userdata-my-agents");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const API = process.env.W4_API_URL ?? "http://localhost:8787";
const HS = process.env.HOMESERVER_URL ?? "http://localhost:8008";
const stamp = Date.now().toString(36);
const me = `agents.${stamp}@example.com`;

async function http(base, method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** Signs someone in through the API (a separate device), as a test peer would. */
async function session(email, displayName) {
  const login = await http(API, "POST", "/auth/email/direct", null, { email });
  const mx = await http(HS, "POST", "/_matrix/client/v3/login", null, { type: "org.matrix.login.jwt", token: login.body.matrixLoginToken, initial_device_display_name: "my-agents test" });
  if (displayName) await http(API, "PATCH", "/me", mx.body.access_token, { displayName });
  return { token: mx.body.access_token, userId: mx.body.user_id };
}

function app(steps, name) {
  const script = join(HARNESS, `${name}.json`);
  writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `agents_${stamp.slice(-5)}`))));
  return new Promise((resolve) => {
    let failed = false;
    const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
        if (/\[harness\].*(not found|timeout|no input|still there|failed)/i.test(line)) failed = true;
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => resolve(!failed && code === 0));
  });
}

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
let ok = await app([...onboarding, "state"], "my-agents-signup");

// Maya becomes a friend (through the API, like accepting a request on her phone).
const alex = await session(me);
const maya = await session(`maya.${stamp}@example.com`, "Maya Cohen");
const request = await http(API, "POST", "/friends/requests", alex.token, { userId: maya.userId });
await http(API, "POST", `/friends/requests/${request.body.id}/accept`, maya.token);
console.log(`[my-agents] Maya Cohen (${maya.userId}) is a friend`);

const steps = [
  "ready",
  "phase:ready",
  "sleep:3000",
  // Add Yael (a free sample) from her store page.
  "go:agent=yael",
  "wait:You'll set up",
  "sleep:600",
  "shot:01-yael-details",
  "dialog-click:Add — Free",
  "wait:Who Yael may talk to for you",
  "sleep:1200",
  "shot:02-yael-config@main",
  // Her settings, as the developer defined them.
  "type:Europe/Lisbon=Europe/Lisbon",
  "type:Maya is vegetarian, Ben avoids nuts=Maya is vegetarian",
  "click:Save settings",
  "wait:settings are saved",
  // Whom she may contact for us: Maya, and the Noa agent.
  "click:People I choose",
  "wait:Maya Cohen",
  "click-in:[aria-label='people']|Maya Cohen",
  "click:Agents I choose",
  "click-in:[aria-label='agents']|Noa",
  "sleep:400",
  "shot:03-yael-permissions@main",
  "click:Save permissions",
  "wait:follows these from now on",
  "go:mine",
  "wait:May contact 1 person · 1 agent",
  "sleep:600",
  "shot:04-my-agents@main",
  // Ask Yael to reach out.
  "go:agent=yael",
  "dialog-click:Start a conversation",
  "wait:I'm Yael",
  "sleep:1200",
  "permissions",
  "click:Follows along",
  "sleep:1000",
  "escape",
  "type:Message everyone…=Please ask Maya Cohen whether she's free for dinner on Friday at 8pm, and bring in Noa to suggest a vegetarian-friendly place near Lisbon. Start the conversation for me.",
  "key:Enter",
  "sent",
  "wait:Yael for",
  "sleep:6000",
  "shot:05-yael-reached-out@main",
  "room:Yael for Alex Rivera",
  // We were invited by our own agent, so we're in already (no "Join" step).
  // Everyone sees our names for our agents: Yael started it, and the Noa she brought in for us is our Noa.
  "wait:Yael started this conversation for you",
  "wait:Yael only contacts people you allowed",
  "wait:Hi everyone, I'm Noa",
  "sleep:4000",
  "shot:06-delegated-room",
  // W4 as Yael.
  "go:mine=yael",
  "wait:Open W4 as Yael",
  "click:Open W4 as Yael",
  "wait:You're viewing W4 as Yael",
  "sleep:1500",
  "shot:07-w4-as-yael",
  "click:Yael for Alex Rivera",
  "sleep:3000",
  "shot:08-w4-as-yael-room",
  "click:Back to my W4",
  "wait:My agents",
  "sleep:800",
  "shot:09-back",
  "state",
];
ok = (await app(steps, "my-agents")) && ok;
console.log(`[my-agents] screenshots in ${OUT}`);
console.log(ok ? "[my-agents] PASS" : "[my-agents] FAILED");
process.exit(ok ? 0 : 1);
