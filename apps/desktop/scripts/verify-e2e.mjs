// Live end-to-end check between two users on different devices:
//  1. Maya (headless, a brand-new device) sends an encrypted ping in "My next guitar".
//  2. The desktop app (real UI, driven by the harness) must decrypt and show it,
//     then answer through the composer.
//  3. Maya must decrypt the desktop app's answer.
// New devices can't read history sent before they existed — that's E2EE working.
// Usage: node scripts/verify-e2e.mjs   (after scripts/screenshots.mjs has set up the account)
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { identity } from "./lib/identities.mjs";
import { sendText, startPeer, timeline, waitFor } from "./lib/peers.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const stamp = Date.now().toString(36);
const ping = `Ping from Maya's new device ${stamp}`;
const pong = `Pong from the desktop app ${stamp}`;

// The desktop account is whoever the harness signed in last (scripts/screenshots.mjs).
// Maya may share several "My next guitar" rooms with older harness accounts, so
// pick the one the current desktop account is in.
const harness = JSON.parse(readFileSync(join(ROOT, ".harness/state.json"), "utf8"));
const desktopUser = JSON.parse(readFileSync(join(ROOT, ".harness/identities.json"), "utf8"))[harness.me]?.userId;
if (!desktopUser) throw new Error(`no identity recorded for the desktop account ${harness.me}; run scripts/screenshots.mjs first`);
const maya = await startPeer(await identity("maya@example.com", "W4 E2E check"));
const room = await waitFor(
  () => maya.getRooms().find((r) => r.name === "My next guitar" && r.getMember(desktopUser)?.membership === "join"),
  30_000,
);
if (!room) throw new Error(`Maya and ${desktopUser} don't share "My next guitar"`);
await sendText(maya, room.roomId, ping);
const wire = room.getLiveTimeline().getEvents().find((e) => e.getContent().body === ping);

const steps = ["ready", "phase:ready", "room:My next guitar", "layout:chat", `wait:${ping}`, "shot:60-e2e-received", "type:Message everyone…=" + pong, "click:Send", `wait:${pong}`, "sent", "sleep:1500", "shot:61-e2e-replied"];
const script = join(ROOT, ".harness/e2e.json");
writeFileSync(script, JSON.stringify(steps));
const t0 = Date.now();
await new Promise((resolve, reject) => {
  const child = spawn(join(ROOT, "node_modules/.bin/electron"), ["."], {
    cwd: ROOT,
    env: { ...electronEnv(), W4_SCREENSHOT: join(ROOT, ".harness/screenshots"), W4_USER_DATA: join(ROOT, ".harness/userdata-main"), W4_HARNESS_SCRIPT: script },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => d.toString().split("\n").filter((l) => l.includes("[harness]")).forEach((l) => console.log(l)));
  child.stderr.on("data", (d) => d.toString().split("\n").filter((l) => l.includes("[harness]")).forEach((l) => console.error(l)));
  child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`app exited ${code}`))));
});
const got = await waitFor(() => timeline(maya, room.roomId).find((e) => e.type === "m.room.message" && e.content.body === pong), 30_000);
const gotEvent = room.getLiveTimeline().getEvents().find((e) => e.getContent().body === pong);
if (!got) {
  // Explain the failure: did the answer never arrive, or arrive undecryptable?
  const recent = room.getLiveTimeline().getEvents().slice(-6).map((e) => ({
    type: e.getType(),
    wire: e.getWireType(),
    sender: e.getSender(),
    ageS: Math.round((Date.now() - e.getTs()) / 1000),
    utd: e.isDecryptionFailure(),
    reason: e.decryptionFailureReason ?? undefined,
    body: e.getContent().body?.slice(0, 40),
  }));
  console.log("Maya's latest events:", JSON.stringify(recent, null, 2));
}
const report = {
  room: room.roomId,
  pingWireType: wire?.getWireType(),
  desktopUser,
  mayaDecryptedPong: Boolean(got),
  pongWireType: gotEvent?.getWireType(),
  pongSender: gotEvent?.getSender(),
  seconds: Math.round((Date.now() - t0) / 1000),
};
console.log(JSON.stringify(report, null, 2));
maya.stopClient();
process.exit(report.mayaDecryptedPong ? 0 : 1);
