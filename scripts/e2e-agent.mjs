#!/usr/bin/env node
// End-to-end check of the agent platform against the real local stack:
// Synapse (E2EE) + the agent gateway + a real LLM.
//
//   1. log in a fresh test user (dev JWT from /.env)
//   2. create an encrypted DM with an agent (a hosted one, run by the gateway: --agent @agent-<id>:w4.local)
//   3. ask for an electric guitar; wait (≤90s) for a decrypted text reply
//      and a w4.app card
//   4. call w4_state_update through a w4.app.call and verify the
//      w4.app.update that comes back carries the patched state
//
// Usage: node scripts/e2e-agent.mjs --agent @agent-<id>:w4.local [--timeout 90]
// Needs the gateway running: pnpm --filter @w4/agent-gateway dev
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "packages/agent-sdk/package.json"));
const { MatrixClient, SimpleFsStorageProvider, RustSdkCryptoStorageProvider, LogService, LogLevel } = require("@vector-im/matrix-bot-sdk");

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const env = Object.fromEntries(
  readFileSync(join(root, ".env"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const HS = env.HOMESERVER_URL ?? "http://localhost:8008";
const AGENT = opt("agent", "");
if (!AGENT) {
  console.error("Usage: node scripts/e2e-agent.mjs --agent @agent-<id>:w4.local [--timeout 90]");
  process.exit(2);
}
const TIMEOUT_S = Number(opt("timeout", "90"));
const PROMPT = "I'm looking for an electric guitar for blues and rock under $1,200";

const t0 = Date.now();
const log = (...parts) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s]`, ...parts);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(pred, ms, label) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const v = pred();
    if (v) return v;
    await sleep(200);
  }
  throw new Error(`timed out after ${Math.round(ms / 1000)}s waiting for ${label}`);
}

function devJwt(sub) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ sub, iss: "w4-api", aud: "w4-synapse", iat: now, exp: now + 300 });
  return `${head}.${body}.${createHmac("sha256", env.JWT_SECRET).update(`${head}.${body}`).digest("base64url")}`;
}

async function login(localpart) {
  const res = await fetch(`${HS}/_matrix/client/v3/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "org.matrix.login.jwt", token: devJwt(localpart), initial_device_display_name: "w4 e2e" }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  return res.json();
}

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function main() {
  LogService.setLevel(LogLevel.ERROR);
  LogService.setLogger({ info() {}, debug() {}, trace() {}, warn() {}, error() {} });
  const health = await fetch("http://localhost:8788/health").then((r) => r.json()).catch(() => null);
  log("gateway:", health ? `ok, ${health.running}/${health.agents} agents running, registry=${health.registry}` : "NOT REACHABLE on :8788");

  const localpart = `e2e${randomBytes(4).toString("hex")}`;
  const session = await login(localpart);
  log("logged in test user", session.user_id, "device", session.device_id);
  const dir = mkdtempSync(join(tmpdir(), "w4-e2e-"));
  const client = new MatrixClient(HS, session.access_token, new SimpleFsStorageProvider(join(dir, "sync.json")), new RustSdkCryptoStorageProvider(join(dir, "crypto"), 0));
  await client.setDisplayName("E2E Tester");

  const events = [];
  const encryptedIds = new Set();
  client.on("room.encrypted_event", (_roomId, ev) => encryptedIds.add(ev.event_id));
  client.on("room.event", (roomId, ev) => {
    if (ev.sender === session.user_id) return;
    events.push({ roomId, ...ev });
  });
  await client.start();

  const roomId = await client.createRoom({ invite: [AGENT], is_direct: true, preset: "trusted_private_chat", name: "E2E: guitar" });
  const encryption = await client.getRoomStateEvent(roomId, "m.room.encryption", "").catch(() => null);
  check("DM is end-to-end encrypted", encryption?.algorithm === "m.megolm.v1.aes-sha2", encryption?.algorithm ?? "no m.room.encryption");
  log("created DM", roomId, "and invited", AGENT);

  await until(() => events.find((e) => e.type === "m.room.member" && e.state_key === AGENT && e.content?.membership === "join"), 30_000, "the agent to join");
  log("agent joined");
  // Agents greet the room when they join; let the intro land before asking.
  const intro = await until(() => events.find((e) => e.type === "m.room.message" && e.content?.["w4.intro"]), 15_000, "the intro").catch(() => null);
  if (intro) log("intro:", JSON.stringify(intro.content.body), "suggestions:", JSON.stringify((intro.content["w4.suggestions"] ?? []).map((s) => s.label)));
  else log("no intro received (continuing)");

  const sentAt = Date.now();
  const sentId = await client.sendMessage(roomId, { msgtype: "m.text", body: PROMPT });
  log("sent:", JSON.stringify(PROMPT));

  const fromAgent = (e) => e.roomId === roomId && e.sender === AGENT && e.origin_server_ts >= sentAt - 1000;
  const isText = (e) => e.type === "m.room.message" && e.content?.msgtype === "m.text" && !e.content?.["m.relates_to"]?.rel_type && !e.content?.["w4.intro"];
  const isApp = (e) => e.type === "m.room.message" && e.content?.msgtype === "w4.app";
  const deadline = TIMEOUT_S * 1000;
  const reply = await until(() => events.find((e) => fromAgent(e) && isText(e)), deadline, "a text reply");
  log("first reply event after", ((reply.origin_server_ts - sentAt) / 1000).toFixed(1) + "s");
  const app = await until(() => events.find((e) => fromAgent(e) && isApp(e)), Math.max(5_000, deadline - (Date.now() - sentAt)), "a w4.app card");
  await sleep(2500); // let streaming edits settle
  const edits = events.filter((e) => e.content?.["m.relates_to"]?.rel_type === "m.replace" && e.content["m.relates_to"].event_id === reply.event_id);
  const finalText = edits.length ? edits[edits.length - 1].content["m.new_content"].body : reply.content.body;
  check("decrypted text reply from the agent", !!finalText && encryptedIds.has(reply.event_id), `${edits.length} streaming edit(s)`);
  console.log("\n--- reply ---\n" + finalText + "\n--- suggestions: " + JSON.stringify((edits.at(-1)?.content["m.new_content"]?.["w4.suggestions"] ?? reply.content["w4.suggestions"] ?? []).map((s) => s.label)) + "\n");

  const card = app.content["w4.app"];
  const sc = card.initialResult?.structuredContent ?? {};
  const html = card.resource?.html ?? "";
  check("w4.app card received (encrypted)", encryptedIds.has(app.event_id) && !!card?.title, `"${card.title}" — ${card.summary}`);
  log("app:", JSON.stringify({ uri: card.resource?.uri, icon: card.icon, htmlBytes: html.length, uploaded: !html && !!(card.resource?.file || card.resource?.url), stateKeys: Object.keys(sc.state ?? {}), version: sc.version }));
  if (sc.state?.options) log("options:", sc.state.options.map((o) => `${o.name} $${o.price}`).join(" · "));

  // Shared state through the MCP Apps host tool, exactly as an app's tools/call would.
  const callId = `e2e_${randomBytes(4).toString("hex")}`;
  const stamp = Date.now();
  const patch = { e2eCheck: { $me: stamp }, ...(typeof sc.state?.budgetValue === "number" ? { budgetValue: 1000 } : {}) };
  await client.sendEvent(roomId, "w4.app.call", { appEventId: app.event_id, callId, agent: AGENT, name: "w4_state_update", arguments: { patch, description: "E2E check" } });
  log("sent w4.app.call w4_state_update", JSON.stringify(patch));
  const update = await until(() => events.find((e) => e.type === "w4.app.update" && e.content?.appEventId === app.event_id && e.sender === AGENT), 20_000, "w4.app.update");
  const result = await until(() => events.find((e) => e.type === "w4.app.result" && e.content?.callId === callId), 20_000, "w4.app.result");
  const st = update.content.result?.structuredContent?.state ?? {};
  check("w4.app.update has the patched state", st.e2eCheck?.[session.user_id] === stamp && (patch.budgetValue === undefined || st.budgetValue === 1000), `version ${update.content.version}, e2eCheck=${JSON.stringify(st.e2eCheck)}${patch.budgetValue ? `, budgetValue=${st.budgetValue}` : ""}`);
  check("w4.app.result answers the call", !result.content.result?.isError && result.content.result?.structuredContent?.caller?.userId === session.user_id, `caller=${result.content.result?.structuredContent?.caller?.userId}`);
  check("app events were encrypted on the wire", encryptedIds.has(update.event_id) && encryptedIds.has(result.event_id));

  client.stop();
  rmSync(dir, { recursive: true, force: true });
  void sentId;
}

main()
  .then(() => {
    const failed = results.filter((r) => !r.ok);
    log(failed.length ? `FAILED ${failed.length}/${results.length}` : `ALL ${results.length} CHECKS PASSED`);
    process.exit(failed.length ? 1 : 0);
  })
  .catch((err) => {
    log("ERROR", err.message);
    process.exit(1);
  });
