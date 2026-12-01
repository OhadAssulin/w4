// Reusable harness identities. First sign-in goes through the real API email
// flow; later runs log in a fresh device with a dev JWT signed with the local
// .env secret (same token the API would mint), sparing the email rate limits.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { SignJWT } from "jose";
import { sdk, signIn } from "./peers.mjs";

const ROOT = join(import.meta.dirname, "../..");
const STATE = join(ROOT, ".harness/identities.json");
const HS = process.env.W4_HOMESERVER_URL ?? "http://localhost:8008";

function readEnv() {
  const file = join(ROOT, "../../.env");
  const env = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  return env;
}

function load() {
  return existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
}

function save(state) {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}

async function jwtLogin(localpart, deviceName) {
  const secret = new TextEncoder().encode(readEnv().JWT_SECRET);
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(localpart).setIssuer("w4-api").setAudience("w4-synapse").setIssuedAt().setExpirationTime("120s").sign(secret);
  const tmp = sdk.createClient({ baseUrl: HS });
  const login = await tmp.loginRequest({ type: "org.matrix.login.jwt", token, initial_device_display_name: deviceName });
  return { homeserverUrl: HS, userId: login.user_id, deviceId: login.device_id, accessToken: login.access_token, isNew: false };
}

/** Signs in `email` with a new device, reusing the account if we've seen it. */
export async function identity(email, deviceName = "Web4 harness peer") {
  const state = load();
  const known = state[email];
  if (known) return jwtLogin(known.localpart, deviceName);
  const id = await signIn(email, deviceName);
  state[email] = { localpart: id.userId.slice(1).split(":")[0], userId: id.userId };
  save(state);
  return id;
}

export function rememberIdentity(email, userId) {
  const state = load();
  state[email] = { localpart: userId.slice(1).split(":")[0], userId };
  save(state);
}
