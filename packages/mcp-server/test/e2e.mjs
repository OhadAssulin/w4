#!/usr/bin/env node
// End-to-end check of the Web4 MCP server against the real local stack.
//
//   1. a person signs in through the API (email code read from Mailpit)
//   2. they register an "mcp" agent in the developer portal → agentToken
//   3. the MCP server is started over stdio by a real MCP client
//   4. the person opens an encrypted DM with the agent and says hi
//   5. the MCP client reads it from w4_inbox, replies with w4_send_message,
//      posts a poll app with w4_create_app, and reads the app state back
//
// Usage: node packages/mcp-server/test/e2e.mjs   (API on :8787, Synapse on :8008)
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..");
const root = join(pkg, "../..");
const require = createRequire(join(root, "packages/agent-sdk/package.json"));
const { MatrixClient, SimpleFsStorageProvider, RustSdkCryptoStorageProvider, LogService, LogLevel } = require("@vector-im/matrix-bot-sdk");
const { Client } = await import(join(pkg, "node_modules/@modelcontextprotocol/client/dist/index.mjs"));
const { StdioClientTransport } = await import(join(pkg, "node_modules/@modelcontextprotocol/client/dist/stdio.mjs"));

const env = Object.fromEntries(readFileSync(join(root, ".env"), "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const API = env.API_URL ?? "http://localhost:8787";
const HS = env.HOMESERVER_URL ?? "http://localhost:8008";
const MAILPIT = "http://localhost:8025";
const t0 = Date.now();
const log = (...p) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s]`, ...p);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
async function until(fn, ms, label) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
    const v = await fn();
    if (v) return v;
  }
  throw new Error(`timed out waiting for ${label}`);
}
async function api(method, path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}

async function signIn() {
  const email = `mcp.${randomBytes(3).toString("hex")}@example.com`;
  await api("POST", "/auth/email/start", { body: { email } });
  const code = await until(async () => {
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    return found.messages?.[0]?.Subject?.match(/\b(\d{6})\b/)?.[1];
  }, 15_000, "the sign-in email");
  const login = await api("POST", "/auth/code/verify", { body: { target: email, code } });
  const res = await fetch(`${HS}/_matrix/client/v3/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "org.matrix.login.jwt", token: login.matrixLoginToken }) });
  return res.json();
}

async function main() {
  LogService.setLevel(LogLevel.ERROR);
  LogService.setLogger({ info() {}, debug() {}, trace() {}, warn() {}, error() {} });

  const session = await signIn();
  log("person signed in", session.user_id);
  const agentId = `mcp-e2e-${randomBytes(3).toString("hex")}`;
  const reg = await api("POST", "/developer/agents", {
    token: session.access_token,
    body: { id: agentId, name: "Claude Code", tagline: "A coding agent connected over MCP", publisher: { name: "E2E" }, runtime: { type: "mcp" }, scopes: ["read_conversation", "post_messages", "post_apps", "request_approvals"] },
  });
  check("developer portal issued MCP agent credentials", reg.credentials?.agentToken?.length > 10, reg.agent.mxid);

  const store = mkdtempSync(join(tmpdir(), "w4-mcp-e2e-"));
  const transport = new StdioClientTransport({
    command: join(pkg, "node_modules/.bin/tsx"),
    args: [join(pkg, "src/index.ts")],
    env: { ...process.env, W4_AGENT_TOKEN: reg.credentials.agentToken, W4_AGENT_STORE: join(store, "agent"), W4_API_URL: API, W4_LOG_LEVEL: "warn" },
    stderr: "inherit",
  });
  const mcp = new Client({ name: "e2e", version: "1.0.0" });
  await mcp.connect(transport);
  const { tools } = await mcp.listTools();
  check("MCP server lists Web4 tools", tools.length >= 10, tools.map((t) => t.name).join(", "));
  const call = async (name, args = {}) => {
    const r = await mcp.callTool({ name, arguments: args });
    const text = r.content?.[0]?.text ?? "";
    if (r.isError) throw new Error(`${name}: ${text}`);
    return JSON.parse(text);
  };

  // The person opens an encrypted DM with the agent.
  const dir = mkdtempSync(join(tmpdir(), "w4-mcp-user-"));
  const person = new MatrixClient(HS, session.access_token, new SimpleFsStorageProvider(join(dir, "sync.json")), new RustSdkCryptoStorageProvider(join(dir, "crypto"), 0));
  const seen = [];
  const encrypted = new Set();
  person.on("room.encrypted_event", (_r, ev) => encrypted.add(ev.event_id));
  person.on("room.event", (roomId, ev) => ev.sender !== session.user_id && seen.push({ roomId, ...ev }));
  await person.start();
  const roomId = await person.createRoom({ invite: [reg.agent.mxid], is_direct: true, preset: "trusted_private_chat", name: "MCP e2e" });
  await until(() => seen.find((e) => e.type === "m.room.member" && e.state_key === reg.agent.mxid && e.content?.membership === "join"), 30_000, "the agent to join");
  log("agent joined the encrypted DM");
  await sleep(1500);
  await person.sendMessage(roomId, { msgtype: "m.text", body: "Hey! Can you set up a quick lunch poll for us?" });

  // The MCP client drives the agent.
  let items = [];
  await until(async () => {
    items = items.concat((await call("w4_inbox", { wait_seconds: 10 })).items);
    return items.find((i) => i.kind === "message");
  }, 45_000, "the message in w4_inbox");
  const msg = items.find((i) => i.kind === "message");
  check("w4_inbox delivered the decrypted message", msg.text.includes("lunch poll") && msg.reason === "direct", `${msg.senderName}: ${msg.text}`);

  const convs = (await call("w4_list_conversations")).conversations;
  check("w4_list_conversations shows the DM", convs.some((c) => c.roomId === roomId && c.encrypted), `${convs.length} conversation(s)`);
  const history = (await call("w4_read_conversation", { room_id: roomId, limit: 10 })).messages;
  check("w4_read_conversation returns history", history.some((m) => m.body.includes("lunch poll")));

  await call("w4_send_message", { room_id: roomId, text: "Sure! Here's a poll.", suggestions: ["Add another option"] });
  const app = await call("w4_create_app", {
    room_id: roomId, title: "Lunch?", summary: "Pick where we eat", icon: "utensils", template: "poll",
    data: { heading: "Lunch today?", options: [{ id: "tacos", name: "Tacos" }, { id: "ramen", name: "Ramen" }] },
  });
  const reply = await until(() => seen.find((e) => e.roomId === roomId && e.content?.body === "Sure! Here's a poll."), 15_000, "the reply");
  check("person received the encrypted reply", encrypted.has(reply.event_id), JSON.stringify((reply.content["w4.suggestions"] ?? []).map((s) => s.label)));
  const card = await until(() => seen.find((e) => e.event_id === app.eventId), 15_000, "the app card");
  check("person received the app card", card.content?.msgtype === "w4.app" && encrypted.has(card.event_id), card.content["w4.app"]?.title);

  await call("w4_update_app", { room_id: roomId, app_event_id: app.eventId, patch: { note: "from MCP" } });
  const state = await call("w4_get_app_state", { room_id: roomId, app_event_id: app.eventId });
  const update = await until(() => seen.find((e) => e.type === "w4.app.update" && e.content?.appEventId === app.eventId), 15_000, "w4.app.update");
  check("app state round-trips", state.state?.note === "from MCP" && update.content.result?.structuredContent?.state?.note === "from MCP", `version ${state.version}`);

  await mcp.close();
  person.stop();
  rmSync(dir, { recursive: true, force: true });
  rmSync(store, { recursive: true, force: true });
  const ok = results.every(Boolean);
  log(ok ? `ALL ${results.length} CHECKS PASSED` : "SOME CHECKS FAILED");
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
