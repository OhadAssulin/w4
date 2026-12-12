#!/usr/bin/env node
// Push from the server to the Mac, end to end against the local stack:
//  A. Headless: Maya registers a Mac device with the API and a Synapse pusher (as
//     W4's main process does) and opens GET /push/stream. Ben invites her to an
//     encrypted room and writes: both arrive as pushes, the message without its text.
//  B. The real app: you sign up in W4 (harness) with W4_BACKGROUND=1, Ben invites you,
//     you join. While the window is up, pushes are only logged (the UI notifies).
//     When the harness quits W4, it stays in the menu bar ("keep notifying me after I
//     quit"): Ben writes again and that copy shows "Ben · New message". Opening W4 again
//     (a second launch) would bring the real W4 back (dry run: logged).
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/push-test.mjs
// Needs Synapse (with ip_range_whitelist for the gateway), the API and EMAIL_SIGNIN=direct.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { electronEnv } from "./electron-env.mjs";
import { signUp } from "./lib/duo.mjs";
import { sdk, sleep, startPeer, waitFor } from "./lib/peers.mjs";

const API = process.env.W4_API_URL ?? "http://localhost:8787";
const HS = process.env.HOMESERVER_URL ?? "http://localhost:8008";
const ROOT = join(import.meta.dirname, "..");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const OUT = join(ROOT, ".harness/push");
const s = Date.now().toString(36).slice(-6);
const problems = [];
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${label}${!ok && detail ? ` — ${String(detail).slice(0, 400)}` : ""}`);
  if (!ok) problems.push(label);
};

async function http(method, url, token, body) {
  const res = await fetch(url, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** Email sign-in without a code, then the Matrix login the apps do. */
async function person(name) {
  const login = await http("POST", `${API}/auth/email/direct`, null, { email: `${name.toLowerCase()}.push.${s}@example.com` });
  if (login.status !== 200) throw new Error(`sign-in failed (${login.status}): is EMAIL_SIGNIN=direct?`);
  const mx = await http("POST", `${HS}/_matrix/client/v3/login`, null, { type: "org.matrix.login.jwt", token: login.body.matrixLoginToken, initial_device_display_name: "push test" });
  await http("PATCH", `${API}/me`, mx.body.access_token, { displayName: `${name} ${s}` });
  return { name: `${name} ${s}`, userId: mx.body.user_id, deviceId: mx.body.device_id, accessToken: mx.body.access_token, homeserverUrl: HS };
}

/** Reads a push stream's events into `got` (and the raw text, to look for leaks). */
function readStream(res, got, raw) {
  void (async () => {
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of res.body) {
      const text = decoder.decode(chunk, { stream: true });
      raw.push(text);
      buffer += text;
      let idx;
      while ((idx = buffer.indexOf("\n\n")) >= 0) {
        const line = buffer.slice(0, idx).split("\n").find((l) => l.startsWith("data: "));
        buffer = buffer.slice(idx + 2);
        if (line) got.push(JSON.parse(line.slice(6)));
      }
    }
  })().catch(() => undefined);
}

const encrypted = [{ type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } }];
const say = (client, roomId, body) => client.sendEvent(roomId, "m.room.message", { msgtype: "m.text", body });

// ---------- A. The gateway, headless ----------
const ben = await person("Ben");
const maya = await person("Maya");
const benClient = await startPeer(ben);
const reg = await http("PUT", `${API}/push/devices/mac`, maya.accessToken, { deviceId: maya.deviceId, name: "Push test Mac" });
check(reg.status === 200 && reg.body.appId === "chat.w4.mac" && reg.body.deviceId === maya.deviceId, "the API registers Maya's Mac", JSON.stringify(reg.body));
const pusher = await http("POST", `${HS}/_matrix/client/v3/pushers/set`, maya.accessToken, {
  kind: "http", app_id: reg.body.appId, pushkey: reg.body.pushkey, app_display_name: "W4", device_display_name: "Push test Mac", lang: "en", data: { url: reg.body.gatewayUrl },
});
check(pusher.status === 200, "Synapse takes the pusher", JSON.stringify(pusher.body));
const ctrl = new AbortController();
const stream = await fetch(`${API}/push/stream?deviceId=${encodeURIComponent(maya.deviceId)}`, { headers: { authorization: `Bearer ${maya.accessToken}` }, signal: ctrl.signal });
check(stream.status === 200, "Maya's Mac opens its push stream", stream.status);
const got = [];
const raw = [];
readStream(stream, got, raw);
const roomA = (await benClient.createRoom({ preset: sdk.Preset.PrivateChat, name: `Push test ${s}`, invite: [maya.userId], initial_state: encrypted })).room_id;
const invite = await waitFor(() => got.find((p) => p.invite && p.roomId === roomA), 30_000);
check(Boolean(invite) && invite.senderName === ben.name && invite.roomName === `Push test ${s}`, "Ben's invite reaches Maya's Mac as a push", JSON.stringify(got));
await http("POST", `${HS}/_matrix/client/v3/join/${encodeURIComponent(roomA)}`, maya.accessToken, {});
await waitFor(() => benClient.getRoom(roomA)?.getMember(maya.userId)?.membership === "join", 15_000);
await say(benClient, roomA, `The secret is ${s}-4242`);
const message = await waitFor(() => got.find((p) => p.type === "m.room.encrypted" && p.roomId === roomA), 30_000);
check(Boolean(message) && message.senderName === ben.name && message.body === null, "his encrypted message arrives as a push: who and where", JSON.stringify(message));
check(!raw.join("").includes("4242"), "…and the server never had its text to send");
ctrl.abort();

// ---------- B. The real app: in the window, then in the menu bar ----------
const userData = join(OUT, "userdata");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(userData, { recursive: true });
const steps = [
  ...signUp({ name: `Pia ${s}`, handle: `pia_${s}`, email: `pia.push.${s}@example.com` }),
  "state",
  "sleep:12000",
  "join-invites",
  "sleep:6000",
  "state",
];
writeFileSync(join(OUT, "steps.json"), JSON.stringify(steps));
const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: userData, W4_HARNESS_SCRIPT: join(OUT, "steps.json"), W4_BACKGROUND: "1", W4_NOTIFY_LOG: "1", W4_BACKGROUND_DRY: "1" };
delete env.W4_API_URL;
delete env.W4_HOMESERVER_URL;
const lines = [];
let me = null;
let roomB = null;
const app = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
const onData = (d) => {
  for (const line of d.toString().split("\n")) {
    if (!/^\[(push|notify|harness)\]|\[renderer:error\]/.test(line)) continue;
    console.log(`  ${line.slice(0, 240)}`);
    lines.push(line);
    const state = line.match(/\[harness\] state → (\{.*\})/);
    if (state && !me) {
      me = JSON.parse(state[1]).userId;
      void benClient.createRoom({ preset: sdk.Preset.PrivateChat, name: `Push to Mac ${s}`, invite: [me], initial_state: encrypted }).then((r) => (roomB = r.room_id));
    }
  }
};
app.stdout.on("data", onData);
app.stderr.on("data", onData);
const exited = new Promise((r) => app.on("exit", r));
const has = (re) => lines.some((l) => re.test(l));

await exited;
check(Boolean(me && roomB), "you signed up in W4 and Ben invited you", `${me} ${roomB}`);
check(has(/\[push\] registered @/), "W4 registered this Mac for push once you signed in");
check(has(/\[push\] invite in .*: the window shows it/), "while the window is up, a push is only logged (the UI notifies)");
check(has(/\[harness\] state → .*"phase":"ready"/), "the harness finished");

const background = await waitFor(() => lines.find((l) => /\[push\] background: running for @/.test(l)), 30_000);
check(Boolean(background), "quitting W4 left it in the menu bar", lines.filter((l) => l.includes("background")).join(" | "));
await waitFor(() => lines.filter((l) => l.includes("[push] stream open")).length >= 2, 30_000);
await waitFor(() => benClient.getRoom(roomB)?.getMember(me)?.membership === "join", 15_000);
await sleep(1500);
await say(benClient, roomB, "Are you coming tonight?");
const shown = await waitFor(() => lines.map((l) => l.match(/^\[notify\] (\{.*\})/)?.[1]).filter(Boolean).map((j) => JSON.parse(j)).find((n) => n.roomId === roomB), 30_000);
check(Boolean(shown) && shown.title === ben.name && shown.body === "New message", "the menu bar copy shows Ben's message: who, not what", JSON.stringify(shown));

// Opening W4 again while it's in the menu bar: it would hand over to the real W4 (dry run).
const second = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_USER_DATA: userData }, stdio: "ignore" });
await new Promise((r) => second.on("exit", r));
check(Boolean(await waitFor(() => has(/\[push\] would open W4/), 15_000)), "opening W4 again hands over from the menu bar copy");

// Quit the menu bar copy ("Quit W4 completely").
const bgPid = Number(background?.match(/\(pid (\d+)\)/)?.[1]);
if (bgPid) {
  try {
    process.kill(bgPid, "SIGTERM");
  } catch {
    // already gone
  }
}
benClient.stopClient();
console.log(problems.length ? `\n[push-test] FAILED (${problems.length}): ${problems.join("; ")}` : "\n[push-test] PASS");
process.exit(problems.length ? 1 : 0);
