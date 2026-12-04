#!/usr/bin/env node
// End-to-end check of "whom an agent may talk to" against the real stack:
// the W4 API decides, Synapse (infra/synapse/modules/w4_agent_policy.py)
// enforces it on every invite.
//
//   1. an agent can't invite someone its person hasn't allowed (403 from Synapse)
//   2. it can always invite the person who added it
//   3. once that person allows it, /agent-api/outreach grants it and the invite goes through
//   4. a person can't invite a paid agent until they've added (paid for) it
//
// Usage: node scripts/e2e-agent-policy.mjs   (needs Synapse with the module + the API)
const API = process.env.W4_API_URL ?? "http://localhost:8787";
const HS = process.env.HOMESERVER_URL ?? "http://localhost:8008";
const stamp = Date.now().toString(36);
let failures = 0;
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

async function http(base, method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const api = (method, path, token, body) => http(API, method, path, token, body);
const mx = (method, path, token, body) => http(HS, method, `/_matrix/client/v3${path}`, token, body);

async function matrixLogin(matrixLoginToken, device) {
  const res = await mx("POST", "/login", null, { type: "org.matrix.login.jwt", token: matrixLoginToken, initial_device_display_name: device });
  if (!res.body?.access_token) throw new Error(`matrix login failed: ${JSON.stringify(res.body)}`);
  return { token: res.body.access_token, userId: res.body.user_id };
}

async function person(name) {
  const login = await api("POST", "/auth/email/direct", null, { email: `${name}.${stamp}@example.com` });
  if (login.status !== 200) throw new Error(`sign-in failed (${login.status}): is EMAIL_SIGNIN=direct?`);
  const s = await matrixLogin(login.body.matrixLoginToken, "policy e2e");
  await api("PATCH", "/me", s.token, { displayName: name[0].toUpperCase() + name.slice(1) });
  return s;
}

const agentBody = (id, extra = {}) => ({ id, name: id.split("-")[0], tagline: "Policy test agent", publisher: { name: "Policy e2e" }, runtime: { type: "sdk" }, visibility: "public", ...extra });

const dev = await person("dev");
const alex = await person("alex");
const maya = await person("maya");
const sam = await person("sam"); // nobody allows anyone to contact Sam
const helperId = `helper-${stamp}`;
const paidId = `paid-${stamp}`;
const created = await api("POST", "/developer/agents", dev.token, agentBody(helperId));
check(created.status === 201, "a developer publishes an agent", JSON.stringify(created.body));
const paid = await api("POST", "/developer/agents", dev.token, agentBody(paidId, { pricing: { type: "subscription", amount: 500, period: "month" } }));
check(paid.status === 201 && paid.body.agent.pricing.label === "$5/month", "and a paid one ($5/month)", JSON.stringify(paid.body));

await api("POST", `/me/agents/${helperId}/install`, alex.token);
const agentLogin = await api("POST", "/agent-auth/login", null, { agentToken: created.body.credentials.agentToken });
const agent = await matrixLogin(agentLogin.body.matrixLoginToken, "policy e2e");

try {
  const room = await mx("POST", "/createRoom", agent.token, { preset: "private_chat", name: "Policy e2e" });
  const roomId = room.body.room_id;
  const inviteMaya = () => mx("POST", `/rooms/${encodeURIComponent(roomId)}/invite`, agent.token, { user_id: maya.userId });

  const refused = await inviteMaya();
  check(refused.status === 403 && /permission/.test(refused.body?.w4_reason ?? ""), "the homeserver refuses an invite nobody allowed", JSON.stringify(refused.body));

  const own = await mx("POST", `/rooms/${encodeURIComponent(roomId)}/invite`, agent.token, { user_id: alex.userId });
  check(own.status === 200, "the agent may always invite the person who added it", JSON.stringify(own.body));

  const denied = await api("POST", "/agent-api/outreach", agent.token, { onBehalfOf: alex.userId, people: [maya.userId] });
  check(denied.body?.allowed === false, "outreach is denied before Alex allows it", JSON.stringify(denied.body));

  await api("PUT", `/me/agents/${helperId}/permissions`, alex.token, { people: { mode: "selected", allow: [maya.userId] } });
  const granted = await api("POST", "/agent-api/outreach", agent.token, { onBehalfOf: alex.userId, people: [maya.userId] });
  check(granted.body?.allowed === true && /^og_/.test(granted.body.grantId ?? ""), "after Alex allows Maya, the API grants it", JSON.stringify(granted.body));
  const through = await inviteMaya();
  check(through.status === 200, "…and the homeserver lets the invite through", JSON.stringify(through.body));

  // The conversation agent.reachOut() opens: one createRoom with the invites and W4 state.
  await api("POST", "/agent-api/outreach", agent.token, { onBehalfOf: alex.userId, people: [maya.userId] });
  const delegated = await mx("POST", "/createRoom", agent.token, {
    preset: "private_chat",
    name: "Helper for Alex",
    invite: [alex.userId, maya.userId],
    initial_state: [{ type: "w4.delegation", state_key: "", content: { agent: agent.userId, onBehalfOf: alex.userId } }],
    power_level_content_override: { events: { "w4.delegation": 100, "w4.room": 0 }, invite: 0 },
  });
  check(delegated.status === 200, "an agent opens a delegated conversation with its person and an allowed friend", JSON.stringify(delegated.body));
  const stranger = await mx("POST", "/createRoom", agent.token, { preset: "private_chat", invite: [sam.userId] });
  check(stranger.status !== 200, "…but not with someone nobody allowed", JSON.stringify(stranger.body));

  const group = await mx("POST", "/createRoom", maya.token, { preset: "private_chat", name: "Maya's group" });
  const gid = encodeURIComponent(group.body.room_id);
  const paidMxid = paid.body.agent.mxid;
  const blocked = await mx("POST", `/rooms/${gid}/invite`, maya.token, { user_id: paidMxid });
  check(blocked.status === 403 && /\$5\/month/.test(blocked.body?.w4_reason ?? ""), "a person can't invite a paid agent they haven't added", JSON.stringify(blocked.body));
  const bought = await api("POST", `/me/agents/${paidId}/install`, maya.token, { accept: { amount: 500, currency: "USD", period: "month" } });
  check(bought.status === 200 && bought.body.install.plan?.provider === "simulated", "Maya subscribes (simulated payment)", JSON.stringify(bought.body));
  const allowed = await mx("POST", `/rooms/${gid}/invite`, maya.token, { user_id: paidMxid });
  check(allowed.status === 200, "…and now she can invite it", JSON.stringify(allowed.body));
} finally {
  await mx("POST", "/logout", agent.token, {});
  await api("DELETE", `/developer/agents/${helperId}`, dev.token);
  await api("DELETE", `/developer/agents/${paidId}`, dev.token);
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll policy checks passed");
process.exit(failures ? 1 : 0);
