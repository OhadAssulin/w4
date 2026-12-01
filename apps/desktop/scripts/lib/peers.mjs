// Headless Web4 participants for the harness and E2E checks: real API sign-in
// (email code read from Mailpit) + matrix-js-sdk with Rust crypto (in memory).
import * as sdk from "matrix-js-sdk";
import { logger } from "matrix-js-sdk/lib/logger.js";

logger.setLevel("error");

export const API = process.env.W4_API_URL ?? "http://localhost:8787";
export const MAILPIT = process.env.W4_MAILPIT_URL ?? "http://localhost:8025";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(method, url, body, token) {
  const res = await fetch(url, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${text}`);
  return data;
}
export const api = (token) => ({
  get: (p) => json("GET", `${API}${p}`, undefined, token),
  post: (p, b) => json("POST", `${API}${p}`, b ?? {}, token),
  patch: (p, b) => json("PATCH", `${API}${p}`, b, token),
  put: (p, b) => json("PUT", `${API}${p}`, b, token),
});

export async function mailCode(email, since) {
  for (let i = 0; i < 80; i++) {
    const list = await (await fetch(`${MAILPIT}/api/v1/messages?limit=30`)).json();
    const msg = list.messages.find((m) => m.To.some((t) => t.Address.toLowerCase() === email.toLowerCase()) && Date.parse(m.Created) >= since - 5000);
    if (msg) {
      const full = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
      const code = `${full.Text ?? ""}`.match(/\b(\d{6})\b/)?.[1];
      if (code) return code;
    }
    await sleep(400);
  }
  throw new Error(`no code for ${email}`);
}

/** Real sign-in: email code via the Web4 API, then Matrix JWT login. */
export async function signIn(email, deviceName = "Web4 harness peer") {
  let since = Date.now();
  for (let attempt = 0; ; attempt++) {
    try {
      await api().post("/auth/email/start", { email });
      break;
    } catch (err) {
      const wait = Number(String(err.message).match(/wait (\d+) seconds/)?.[1] ?? 0);
      if (!wait || attempt > 3) throw err;
      await sleep((wait + 1) * 1000);
      since = Date.now();
    }
  }
  const code = await mailCode(email, since);
  const lr = await api().post("/auth/code/verify", { target: email, code });
  const tmp = sdk.createClient({ baseUrl: lr.homeserverUrl });
  const login = await tmp.loginRequest({ type: "org.matrix.login.jwt", token: lr.matrixLoginToken, initial_device_display_name: deviceName });
  return { ...lr, accessToken: login.access_token, deviceId: login.device_id, userId: login.user_id };
}

/** Starts an E2EE-capable client for a signed-in identity. */
export async function startPeer(identity) {
  const client = sdk.createClient({
    baseUrl: identity.homeserverUrl,
    userId: identity.userId,
    deviceId: identity.deviceId,
    accessToken: identity.accessToken,
  });
  await client.initRustCrypto({ useIndexedDB: false });
  await new Promise((resolve) => {
    client.on(sdk.ClientEvent.Sync, (state) => (state === "PREPARED" || state === "SYNCING") && resolve());
    void client.startClient({ initialSyncLimit: 20, lazyLoadMembers: true });
  });
  return client;
}

export async function waitFor(check, timeout = 60_000, every = 300) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const v = await check();
    if (v) return v;
    await sleep(every);
  }
  return null;
}

/** Decrypted timeline events of a room as plain objects. */
export function timeline(client, roomId) {
  const room = client.getRoom(roomId);
  return (room?.getLiveTimeline().getEvents() ?? []).map((e) => ({
    id: e.getId(),
    type: e.getType(),
    sender: e.getSender(),
    content: e.getContent(),
    failed: e.isDecryptionFailure(),
  }));
}

export async function sendText(client, roomId, body, mentions = []) {
  return client.sendEvent(roomId, "m.room.message", { msgtype: "m.text", body, "m.mentions": { user_ids: mentions } });
}

export { sdk, sleep };
