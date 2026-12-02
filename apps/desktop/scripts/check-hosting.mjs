#!/usr/bin/env node
// Checks that people can reach this Web4 server through its public entry point:
// one person signs in on this machine (localhost), the other through the public
// address, and they exchange end-to-end encrypted messages both ways.
//
//   node apps/desktop/scripts/check-hosting.mjs http://192.168.1.20:8080
//
// Needs EMAIL_SIGNIN=direct on the API (the default in development).
import * as sdk from "matrix-js-sdk";
import { logger } from "matrix-js-sdk/lib/logger.js";

logger.setLevel("error");
// matrix-js-sdk's per-room loggers ignore setLevel; keep only our report on stdout.
const print = console.log.bind(console);
console.log = console.info = console.debug = () => {};
const PUBLIC = (process.argv[2] ?? "").replace(/\/+$/, "");
const LOCAL = process.env.W4_API_URL ?? "http://localhost:8787";
if (!/^https?:\/\//.test(PUBLIC)) {
  console.error("usage: node apps/desktop/scripts/check-hosting.mjs <public server url, e.g. http://192.168.1.20:8080>");
  process.exit(2);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = Date.now().toString(36);
let failed = false;
const check = (ok, label, detail = "") => {
  print(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  — ${detail}` : ""}`);
  if (!ok) failed = true;
  return ok;
};

async function signIn(apiUrl, email) {
  const res = await fetch(`${apiUrl}/auth/email/direct`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(`${apiUrl}/auth/email/direct → ${res.status} ${await res.text()}`);
  const lr = await res.json();
  const tmp = sdk.createClient({ baseUrl: lr.homeserverUrl });
  const login = await tmp.loginRequest({ type: "org.matrix.login.jwt", token: lr.matrixLoginToken, initial_device_display_name: "hosting check" });
  const client = sdk.createClient({ baseUrl: lr.homeserverUrl, userId: login.user_id, deviceId: login.device_id, accessToken: login.access_token });
  await client.initRustCrypto({ useIndexedDB: false });
  await new Promise((resolve) => {
    client.on(sdk.ClientEvent.Sync, (s) => (s === "PREPARED" || s === "SYNCING") && resolve());
    void client.startClient({ initialSyncLimit: 10 });
  });
  return { client, homeserverUrl: lr.homeserverUrl };
}

async function waitFor(fn, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(300);
  }
  return null;
}

const decrypted = (client, roomId, body) =>
  waitFor(async () => {
    const room = client.getRoom(roomId);
    for (const ev of room?.getLiveTimeline().getEvents() ?? []) {
      if (ev.isBeingDecrypted()) await ev.getDecryptionPromise?.();
      if (ev.isEncrypted() && ev.getContent().body === body) return ev;
    }
    return null;
  });

const providers = await fetch(`${PUBLIC}/auth/providers`).then((r) => r.ok).catch(() => false);
if (!check(providers, "public entry point answers", `${PUBLIC}/auth/providers`)) process.exit(1);

const host = await signIn(LOCAL, `host.${stamp}@example.com`);
const guest = await signIn(PUBLIC, `guest.${stamp}@example.com`);
check(guest.homeserverUrl === PUBLIC, "guest gets the public address for Matrix", guest.homeserverUrl);

const { room_id: roomId } = await guest.client.createRoom({
  invite: [host.client.getUserId()],
  is_direct: true,
  initial_state: [{ type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } }],
});
await waitFor(() => host.client.getRoom(roomId));
await host.client.joinRoom(roomId);
await waitFor(() => guest.client.getRoom(roomId)?.getMember(host.client.getUserId())?.membership === "join");

const hello = `hello from the guest ${stamp}`;
await guest.client.sendTextMessage(roomId, hello);
check(Boolean(await decrypted(host.client, roomId, hello)), "host decrypts the guest's message");

const reply = `hi back from the host ${stamp}`;
await host.client.sendTextMessage(roomId, reply);
check(Boolean(await decrypted(guest.client, roomId, reply)), "guest decrypts the host's reply");

host.client.stopClient();
guest.client.stopClient();
print(failed ? "SOME CHECKS FAILED" : "ALL CHECKS PASSED");
process.exit(failed ? 1 : 0);
