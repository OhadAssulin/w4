// Live end-to-end check between two users on different devices:
//  1. Maya (headless, a brand-new device) sends an encrypted ping in "My next guitar".
//  2. The desktop app (real UI, driven by the harness) must decrypt and show it,
//     then answer through the composer.
//  3. Maya must decrypt the desktop app's answer.
// New devices can't read history sent before they existed — that's E2EE working.
// Usage: node scripts/verify-e2e.mjs   (after scripts/screenshots.mjs has set up the account)
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { identity } from "./lib/identities.mjs";
import { sendText, startPeer, timeline, waitFor } from "./lib/peers.mjs";

const ROOT = join(import.meta.dirname, "..");
const stamp = Date.now().toString(36);
const ping = `Ping from Maya's new device ${stamp}`;
const pong = `Pong from the desktop app ${stamp}`;

const maya = await startPeer(await identity("maya@example.com", "Web4 E2E check"));
const room = await waitFor(() => maya.getRooms().find((r) => r.name === "My next guitar"), 30_000);
if (!room) throw new Error("Maya isn't in My next guitar");
await sendText(maya, room.roomId, ping);
const wire = room.getLiveTimeline().getEvents().find((e) => e.getContent().body === ping);

const steps = ["ready", "phase:ready", "room:My next guitar", "layout:chat", `wait:${ping}`, "shot:60-e2e-received", "type:Message everyone…=" + pong, "click:Send", `wait:${pong}`, "sleep:1500", "shot:61-e2e-replied"];
const script = join(ROOT, ".harness/e2e.json");
writeFileSync(script, JSON.stringify(steps));
const t0 = Date.now();
await new Promise((resolve, reject) => {
  const child = spawn(join(ROOT, "node_modules/.bin/electron"), ["."], {
    cwd: ROOT,
    env: { ...process.env, W4_SCREENSHOT: join(ROOT, ".harness/screenshots"), W4_USER_DATA: join(ROOT, ".harness/userdata-main"), W4_HARNESS_SCRIPT: script },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => d.toString().split("\n").filter((l) => l.includes("[harness]")).forEach((l) => console.log(l)));
  child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`app exited ${code}`))));
});
const got = await waitFor(() => timeline(maya, room.roomId).find((e) => e.type === "m.room.message" && e.content.body === pong), 30_000);
const gotEvent = room.getLiveTimeline().getEvents().find((e) => e.getContent().body === pong);
const report = {
  room: room.roomId,
  pingWireType: wire?.getWireType(),
  desktopShowedPing: true,
  mayaDecryptedPong: Boolean(got),
  pongWireType: gotEvent?.getWireType(),
  pongSender: gotEvent?.getSender(),
  seconds: Math.round((Date.now() - t0) / 1000),
};
console.log(JSON.stringify(report, null, 2));
maya.stopClient();
process.exit(report.mayaDecryptedPong ? 0 : 1);
