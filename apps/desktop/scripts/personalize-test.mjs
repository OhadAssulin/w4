// Names and pictures you choose, end to end in the real app:
//  1. the store offers Noa's own pictures; picking one changes how she looks everywhere
//  2. you rename her and upload a photo, cropped to her tile
//  3. she reacts with a fitting emoji to the message she answers
//  4. you rename a friend; the people list shows your name and theirs
//   pnpm --filter @w4/desktop build && node scripts/personalize-test.mjs
// Requires Synapse, the API and the crew (pnpm --filter @w4/crew register && pnpm --filter @w4/crew start).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-personalize");
const USER_DATA = join(HARNESS, "userdata-personalize");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const API = process.env.W4_API_URL ?? "http://localhost:8787";
const HS = process.env.HOMESERVER_URL ?? "http://localhost:8008";
const stamp = Date.now().toString(36);
const me = `faces.${stamp}@example.com`;

async function http(base, method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function session(email, displayName) {
  const login = await http(API, "POST", "/auth/email/direct", null, { email });
  const mx = await http(HS, "POST", "/_matrix/client/v3/login", null, { type: "org.matrix.login.jwt", token: login.body.matrixLoginToken, initial_device_display_name: "personalize test" });
  if (displayName) await http(API, "PATCH", "/me", mx.body.access_token, { displayName });
  return { token: mx.body.access_token, userId: mx.body.user_id };
}

function app(steps, name) {
  const script = join(HARNESS, `${name}.json`);
  writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `faces_${stamp.slice(-5)}`))));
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
let ok = await app([...onboarding, "state"], "personalize-signup");

const alex = await session(me);
const maya = await session(`maya.${stamp}@example.com`, "Maya Cohen");
const request = await http(API, "POST", "/friends/requests", alex.token, { userId: maya.userId });
await http(API, "POST", `/friends/requests/${request.body.id}/accept`, maya.token);

const steps = [
  "ready",
  "phase:ready",
  "sleep:3000",
  // 1. Noa's own pictures, in the store.
  "go:agent=noa",
  "wait:How it looks to you",
  "sleep:1500",
  "shot:01-noa-pictures",
  "click:Show Another look",
  "wait:now shows with",
  "sleep:1200",
  "shot:02-another-look",
  // 2. Your name for her and your own photo, cropped to her tile.
  "click:Give it your own name",
  "wait:Name and picture for Noa",
  "type:Noa=Navi",
  "pick-image:input[type=file]",
  "wait:Drag to move it",
  "sleep:800",
  "shot:03-cropper",
  "click:Use this picture",
  "wait:Your photo",
  "sleep:1200",
  "shot:04-personalize",
  "dialog-click:Save",
  "wait:You'll see Navi",
  "key:Escape",
  "sleep:800",
  "room:Navi",
  "sleep:2000",
  "shot:05-navi-dm",
  // 3. She reacts to what she answers.
  "type:Message Navi…=I'm planning a sushi night with friends tonight. Any tips for ordering for six?",
  "key:Enter",
  "sent",
  "wait-el:[aria-label$='See who reacted']",
  "reactions:sushi night",
  "sleep:6000",
  "shot:06-reaction",
  // 4. Your name for a friend.
  "go:people",
  "wait:Maya Cohen",
  "click:More options for Maya Cohen",
  "click:Name and picture…",
  "wait:Name and picture for Maya Cohen",
  "type:Maya Cohen=Sis",
  "click:Save",
  "wait:You'll see Sis",
  "sleep:800",
  "shot:07-people",
  "state",
];
ok = (await app(steps, "personalize")) && ok;
console.log(`[personalize] screenshots in ${OUT}`);
console.log(ok ? "[personalize] PASS" : "[personalize] FAILED");
process.exit(ok ? 0 : 1);
