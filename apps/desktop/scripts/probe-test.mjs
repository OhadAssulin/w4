#!/usr/bin/env node
// Groups, backgrounds and conversation links, end to end with the Probe test
// agent (examples/agents/probe). Ben uses the real desktop app; Noha is a
// headless participant who publishes Probe, adds it and talks to it.
//  1. Noha's Probe starts a group with Ben: Ben's app joins on its own (Noha is
//     his contact, and W4 says Probe acted for her), with the group's background.
//  2. Ben turns that background off just for himself, then follows it again.
//  3. Probe's message links to a new group: clicking it opens that group.
//  4. Probe's app has a button per group: pressing one opens it.
//  5. Ben turns off "Contacts can add you to groups": the next group waits as an invite.
// Then, unless --no-push: Mac push from the server (apps/desktop/scripts/lib/probe-push.mjs).
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/probe-test.mjs [--no-push]
// Needs the stack (Synapse, Mailpit), the API with email sign-in "direct" (development).
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acceptRequest, signUp } from "./lib/duo.mjs";
import { electronEnv } from "./electron-env.mjs";
import { api, API, sdk, sendText, signIn, startPeer, waitFor } from "./lib/peers.mjs";

const ROOT = join(import.meta.dirname, "..");
const REPO = join(ROOT, "../..");
const OUT = join(ROOT, ".harness/probe");
const s = Date.now().toString(36).slice(-5);
const KNICKS = `Knicks trip ${s}`;
const COURT = `Courtside ${s}`;
const BENCH = `Bench ${s}`;
const ben = { name: "Ben Okafor", handle: `ben_${s}`, email: `ben.probe.${s}@example.com` };
const problems = [];
const log = (m) => console.log(`[probe-test] ${m}`);

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  // 1. Added by a contact's agent: joined on its own, with the group's background.
  `wait-member:${KNICKS}=join`,
  `room:${KNICKS}`,
  "wait:Noha asked me to start this group",
  "wait-el:[data-background='room']",
  "sleep:800",
  "shot:1-joined-with-background",
  // 2. Ben's own choice wins: none for him, then the group's again.
  `click:${KNICKS}: members and details`,
  "click-el:[role='radio'][aria-label='No background']",
  "gone-el:[data-background]",
  "shot:2a-background-off-for-ben",
  `click-el:[role='radio'][aria-label="The conversation's background"]`,
  "wait-el:[data-background='room']",
  "key:Escape",
  "shot:2b-background-back",
  // 3. A conversation's link in a message opens it.
  `wait-member:${COURT}=join`,
  `room:${KNICKS}`,
  `wait:Started ${COURT}`,
  "click-el:a[href^='https://matrix.to/#/!']",
  `wait-open:${COURT}`,
  "sleep:600",
  "shot:3-link-opened-the-group",
  // 4. An app's button opens a conversation (w4.openConversation).
  `room:${KNICKS}`,
  "app-wait:Groups I started for you",
  `app-press:Open@${COURT}`,
  `wait-open:${COURT}`,
  "sleep:600",
  "shot:4-app-opened-the-group",
  // 5. Contacts can't add Ben to groups any more: the next one waits.
  "go:settings=conversations",
  "click-el:[role='switch'][aria-label='Contacts can add you to groups']",
  "wait-privacy:contactsAddToGroups=false",
  "shot:5a-setting-off",
  `wait-member:${BENCH}=invite`,
  "sleep:5000",
  `wait-member:${BENCH}=invite`,
  `room:${BENCH}`,
  "wait:invited you",
  "shot:5b-invite-waits",
  "go:settings=conversations",
  "click-el:[role='switch'][aria-label='Contacts can add you to groups']",
  "wait-privacy:contactsAddToGroups=true",
  "state",
];

/** Ben's app, with a callback for each harness line. Resolves when it exits. */
function launchBen(onLine) {
  const dir = join(OUT, "ben");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "userdata"), { recursive: true });
  writeFileSync(join(dir, "steps.json"), JSON.stringify(benSteps));
  const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: join(dir, "userdata"), W4_HARNESS_SCRIPT: join(dir, "steps.json") };
  const child = spawn(join(ROOT, "node_modules/.bin/electron"), ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const read = (d) => {
    for (const line of d.toString().split("\n")) {
      if (!/\[harness\]|\[renderer:error\]/.test(line)) continue;
      console.log(`ben ${line.slice(0, 300)}`);
      if (/→ (not found|no input|timeout|no room|phase is|no app frame|failed|error:|unknown step|not in the app)/.test(line)) problems.push(line);
      onLine(line);
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  return { dir, done: new Promise((resolve) => child.on("exit", resolve)), kill: () => child.kill() };
}

/** Publishes Probe (as Noha, its developer) and runs it from examples/agents. */
async function startProbe(noha) {
  const id = `probe-${s}`;
  const res = await api(noha.accessToken).post("/developer/agents", { id, name: "Probe", tagline: "Tests W4 groups and links", publisher: { name: "W4 tests" }, runtime: { type: "sdk" }, visibility: "public" });
  const store = mkdtempSync(join(tmpdir(), "w4-probe-"));
  const examples = join(REPO, "examples/agents");
  const child = spawn(join(ROOT, "node_modules/.bin/tsx"), ["probe/index.ts"], {
    cwd: examples,
    env: { ...process.env, W4_AGENT_TOKEN: res.credentials.agentToken, W4_AGENT_STORE: store, W4_API_URL: API, LOG_LEVEL: "warn" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => process.stdout.write(`probe ${d}`));
  child.stderr.on("data", (d) => process.stdout.write(`probe ${d}`));
  return { id, mxid: res.agent.mxid, stop: () => child.kill(), store };
}

/** Noha joins whatever she's invited to (she's headless). */
function autoJoin(client) {
  client.on(sdk.RoomMemberEvent.Membership, (_ev, member) => {
    if (member.userId === client.getUserId() && member.membership === "invite") void client.joinRoom(member.roomId).catch(() => undefined);
  });
}

const roomNamed = (client, name) => client.getRooms().find((r) => r.name === name && r.getMyMembership() === "join");

log(`Ben @${ben.handle}, groups "${KNICKS}", "${COURT}", "${BENCH}"`);
const noha = await signIn(`noha.probe.${s}@example.com`, "probe-test noha");
await api(noha.accessToken).patch("/me", { displayName: "Noha" });
const nohaClient = await startPeer(noha);
autoJoin(nohaClient);
const probe = await startProbe(noha);
await api(noha.accessToken).post(`/me/agents/${probe.id}/install`);
await api(noha.accessToken).put(`/me/agents/${probe.id}/permissions`, { people: { mode: "contacts" } });
const { room_id: probeDm } = await nohaClient.createRoom({ is_direct: true, invite: [probe.mxid], preset: "private_chat", initial_state: [{ type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } }] });
let benId = null;
const toProbe = (roomId, text) => sendText(nohaClient, roomId, `@Probe ${text}`, [probe.mxid]);

const actions = [
  // Ben is signed in: Noha asks to be his contact.
  [/phase:ready → ok/, async () => {
    const found = await waitFor(async () => (await api(noha.accessToken).get(`/users/search?q=${ben.handle}`)).find((p) => p.handle === ben.handle), 30_000);
    if (!found) throw new Error("Ben isn't searchable");
    benId = found.userId;
    await api(noha.accessToken).post("/friends/requests", { userId: benId });
  }],
  // They're contacts: Noha asks Probe for a group with Ben.
  [/click:Accept → ok/, async () => {
    await waitFor(() => nohaClient.getRoom(probeDm)?.getMember(probe.mxid)?.membership === "join", 60_000);
    await toProbe(probeDm, `group with ${benId} called ${KNICKS}`);
  }],
  [/shot:2b-background-back → /, async () => {
    const knicks = await waitFor(() => roomNamed(nohaClient, KNICKS), 30_000);
    await toProbe(knicks.roomId, `group with ${benId} called ${COURT}`);
  }],
  [/shot:3-link-opened-the-group → /, async () => toProbe(roomNamed(nohaClient, KNICKS).roomId, "groups")],
  [/wait-privacy:contactsAddToGroups=false → ok/, async () => toProbe(roomNamed(nohaClient, KNICKS).roomId, `group with ${benId} called ${BENCH}`)],
];

const benApp = launchBen((line) => {
  for (const [re, act] of actions) if (re.test(line)) void act().catch((err) => problems.push(`script: ${err.message}`));
});
await benApp.done;

if (!problems.length && !process.argv.includes("--no-push")) {
  const { pushCheck } = await import("./lib/probe-push.mjs");
  problems.push(...(await pushCheck({ userData: join(benApp.dir, "userdata"), nohaClient, toProbe, knicksRoom: roomNamed(nohaClient, KNICKS)?.roomId, log })));
}

probe.stop();
nohaClient.stopClient();
rmSync(probe.store, { recursive: true, force: true });
log(`screenshots in ${OUT}`);
log(problems.length ? `FAILED\n${problems.join("\n")}` : "PASS");
process.exit(problems.length ? 1 : 0);
