// End-to-end smoke test against the running dev stack (API, Synapse, Mailpit).
//   pnpm --filter @w4/api dev            # in one terminal
//   pnpm --filter @w4/api smoke          # in another
const API = process.env.API_URL ?? "http://localhost:8787";
const HS = process.env.HOMESERVER_URL ?? "http://localhost:8008";
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
const GATEWAY_SECRET = process.env.GATEWAY_SHARED_SECRET;
const run = Date.now().toString(36);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
  return ok;
};

async function api(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    redirect: "manual",
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return json;
}

async function matrixLogin(matrixLoginToken) {
  const res = await fetch(`${HS}/_matrix/client/v3/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "org.matrix.login.jwt", token: matrixLoginToken, initial_device_display_name: "w4 smoke" }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`matrix login failed: ${res.status} ${JSON.stringify(json)}`);
  return json;
}

async function whoami(accessToken) {
  const res = await fetch(`${HS}/_matrix/client/v3/account/whoami`, { headers: { authorization: `Bearer ${accessToken}` } });
  return (await res.json()).user_id;
}

async function mailFor(address) {
  for (let i = 0; i < 40; i++) {
    const q = new URLSearchParams({ query: `to:"${address}"` });
    const list = await (await fetch(`${MAILPIT}/api/v1/search?${q}`)).json();
    const id = list.messages?.[0]?.ID;
    if (id) return (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
    await sleep(250);
  }
  throw new Error(`no email for ${address}`);
}

async function emailSignIn(address) {
  await api("POST", "/auth/email/start", { body: { email: address } });
  const mail = await mailFor(address);
  const code = /\b(\d{6})\b/.exec(mail.Text)?.[1];
  const exchange = /w4:\/\/auth\?code=([A-Za-z0-9_-]+)/.exec(mail.Text)?.[1];
  return { mail, code, exchange };
}

/** Minimal SSE reader collecting SocialEvents. */
function openEvents(accessToken) {
  const events = [];
  const controller = new AbortController();
  const ready = fetch(`${API}/events?access_token=${encodeURIComponent(accessToken)}`, { signal: controller.signal }).then(
    async (res) => {
      if (!res.ok) throw new Error(`SSE ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      (async () => {
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) return;
            buffer += decoder.decode(value, { stream: true });
            let idx;
            while ((idx = buffer.indexOf("\n\n")) >= 0) {
              const chunk = buffer.slice(0, idx);
              buffer = buffer.slice(idx + 2);
              const data = chunk.split("\n").find((l) => l.startsWith("data: "));
              if (data) events.push(JSON.parse(data.slice(6)));
            }
          }
        } catch {
          // aborted
        }
      })();
    },
  );
  const waitFor = async (type, timeoutMs = 5000) => {
    for (let t = 0; t < timeoutMs; t += 100) {
      const found = events.find((e) => e.type === type);
      if (found) return found;
      await sleep(100);
    }
    return null;
  };
  return { ready, events, waitFor, close: () => controller.abort() };
}

/** 1-2. Email (code + magic link) and phone sign-in, through to Synapse and /me. */
async function signIns() {
  const emailA = `maya.${run}@example.com`;
  const a = await emailSignIn(emailA);
  check("email: code delivered to Mailpit", Boolean(a.code), `subject "${a.mail.Subject}"`);
  check("email: magic link in email", Boolean(a.exchange) && a.mail.HTML.includes("/auth/magic?code="));
  const loginA = await api("POST", "/auth/code/verify", { body: { target: emailA, code: a.code } });
  check("email: /auth/code/verify -> LoginResult", Boolean(loginA.matrixLoginToken) && loginA.isNew === true, loginA.userId);
  const sessionA = await matrixLogin(loginA.matrixLoginToken);
  check("email: Synapse JWT login", sessionA.user_id === loginA.userId, sessionA.user_id);
  const meA = await api("GET", "/me", { token: sessionA.access_token });
  check("email: GET /me", meA.userId === loginA.userId && meA.email === emailA, `${meA.userId} ${meA.email}`);
  const patched = await api("PATCH", "/me", { token: sessionA.access_token, body: { displayName: "Maya Smoke", handle: `maya_${run}` } });
  check("profile: PATCH /me", patched.handle === `maya_${run}`, patched.displayName);
  const mxProfile = await (await fetch(`${HS}/_matrix/client/v3/profile/${encodeURIComponent(loginA.userId)}/displayname`, {
    headers: { authorization: `Bearer ${sessionA.access_token}` },
  })).json();
  check("profile: display name mirrored to Matrix", mxProfile.displayname === "Maya Smoke", mxProfile.displayname);

  // Magic link (exchange code) for a third person.
  const emailC = `noa.${run}@example.com`;
  const c = await emailSignIn(emailC);
  const loginC = await api("POST", "/auth/exchange", { body: { code: c.exchange } });
  const sessionC = await matrixLogin(loginC.matrixLoginToken);
  check("magic link: /auth/exchange -> Synapse login", sessionC.user_id === loginC.userId, loginC.userId);
  const reuse = await api("POST", "/auth/exchange", { body: { code: c.exchange } }).catch((e) => e.message);
  check("magic link: one-time only", String(reuse).includes("400"));

  // 2. Phone sign-in with the console driver.
  const phone = `+1415555${String(Math.floor(Math.random() * 9000) + 1000)}`;
  await api("POST", "/auth/phone/start", { body: { phone } });
  const sms = await api("GET", `/dev/sms/latest?to=${encodeURIComponent(phone)}`);
  check("phone: console SMS code", /^\d{6}$/.test(sms.code));
  const loginB = await api("POST", "/auth/code/verify", { body: { target: phone, code: sms.code } });
  const sessionB = await matrixLogin(loginB.matrixLoginToken);
  const meB = await api("GET", "/me", { token: sessionB.access_token });
  check("phone: verify -> Synapse login -> /me", meB.phone === phone && sessionB.user_id === meB.userId, `${meB.userId} ${meB.phone}`);
  await api("PATCH", "/me", { token: sessionB.access_token, body: { displayName: "Ben Smoke" } });
  return { sessionA, sessionB, sessionC, meA, meB, loginC };
}

/** 3. Friend request -> accept, SSE delivery, invite create -> preview -> redeem. */
async function social({ sessionA, sessionB, sessionC, meA, meB, loginC }) {
  const streamA = openEvents(sessionA.access_token);
  const streamB = openEvents(sessionB.access_token);
  await Promise.all([streamA.ready, streamB.ready]);
  await sleep(200);
  const request = await api("POST", "/friends/requests", { token: sessionA.access_token, body: { userId: meB.userId, message: "Hi Ben!" } });
  check("friends: request created", request.status === "pending", request.id);
  const gotRequest = await streamB.waitFor("friend_request");
  check("sse: B receives friend_request", gotRequest?.request.id === request.id);
  const incoming = await api("GET", "/friends/requests", { token: sessionB.access_token });
  check("friends: B sees incoming request", incoming.incoming.some((r) => r.id === request.id));
  const accepted = await api("POST", `/friends/requests/${request.id}/accept`, { token: sessionB.access_token });
  check("friends: accepted", accepted.status === "accepted");
  const [accA, accB] = await Promise.all([streamA.waitFor("friend_accepted"), streamB.waitFor("friend_accepted")]);
  check("sse: both receive friend_accepted", accA?.friend.profile.userId === meB.userId && accB?.friend.profile.userId === meA.userId);
  const [friendsA, friendsB] = await Promise.all([
    api("GET", "/friends", { token: sessionA.access_token }),
    api("GET", "/friends", { token: sessionB.access_token }),
  ]);
  check(
    "friends: /friends shows both",
    friendsA.some((f) => f.profile.userId === meB.userId) && friendsB.some((f) => f.profile.userId === meA.userId),
    `A: ${friendsA.map((f) => f.profile.displayName)} | B: ${friendsB.map((f) => f.profile.displayName)}`,
  );

  const invite = await api("POST", "/invites", {
    token: sessionA.access_token,
    body: { roomId: `!smoke${run}:w4.local`, roomName: "Weekend crew" },
  });
  check("invites: created", invite.token.length === 22 && invite.url === `w4://invite/${invite.token}`, invite.url);
  const preview = await api("GET", `/invites/${invite.token}`);
  check("invites: public preview", preview.inviter.userId === meA.userId && preview.roomName === "Weekend crew");
  const redeemed = await api("POST", `/invites/${invite.token}/redeem`, { token: sessionC.access_token });
  check("invites: redeemed -> friends", redeemed.friend.profile.userId === meA.userId);
  const inviteEvent = await streamA.waitFor("invite_redeemed");
  check("sse: inviter receives invite_redeemed", inviteEvent?.profile.userId === loginC.userId, inviteEvent?.roomId);
  streamA.close();
  streamB.close();
}

/** 4. Catalog (no W4-run agents), gateway login for a hosted agent, developer registration + agent-token login. */
async function registry({ sessionA, meA }) {
  const agents = await api("GET", "/agents");
  check("registry: W4 runs no agents of its own", agents.every((x) => !x.firstParty), agents.map((x) => x.id).join(","));
  const hostedId = `smoke-hosted-${run}`;
  await api("POST", "/developer/agents", {
    token: sessionA.access_token,
    body: { id: hostedId, name: "Smoke Host", tagline: "Hosted by the gateway", publisher: { name: "Smoke Labs" }, runtime: { type: "hosted", systemPrompt: "You are a smoke test." } },
  });
  const internal = await api("GET", "/internal/agents?runtime=hosted,webhook", { token: GATEWAY_SECRET });
  check("internal: hosted agents with system prompts", internal.some((x) => x.id === hostedId && x.runtime.systemPrompt.length > 0));
  const hostedLogin = await api("POST", `/internal/agents/${hostedId}/login`, { token: GATEWAY_SECRET });
  const hostedSession = await matrixLogin(hostedLogin.matrixLoginToken);
  check("internal: a hosted agent logs into Synapse", (await whoami(hostedSession.access_token)) === `@agent-${hostedId}:w4.local`, hostedSession.user_id);
  const agentView = await api("GET", `/profiles/${encodeURIComponent(meA.userId)}`, { token: hostedSession.access_token });
  check("agents: read-only access with agent token", agentView.userId === meA.userId);

  const devId = `smoke-${run}`;
  const registered = await api("POST", "/developer/agents", {
    token: sessionA.access_token,
    body: {
      id: devId,
      name: "Smoke Bot",
      tagline: "Registered by the smoke test",
      publisher: { name: "Smoke Labs", verified: true },
      runtime: { type: "sdk" },
    },
  });
  check(
    "developer: agent registered with credentials",
    registered.credentials.agentToken.startsWith("w4at_") && registered.agent.publisher.verified === false,
    registered.credentials.mxid,
  );
  const sdkLogin = await api("POST", "/agent-auth/login", { body: { agentToken: registered.credentials.agentToken } });
  const sdkSession = await matrixLogin(sdkLogin.matrixLoginToken);
  check("agent-auth: sdk agent logs into Synapse", (await whoami(sdkSession.access_token)) === `@agent-${devId}:w4.local`, sdkSession.user_id);
  await api("DELETE", `/developer/agents/${devId}`, { token: sessionA.access_token });
}

async function main() {
  console.log(`API ${API}  homeserver ${HS}  run ${run}\n`);
  const people = await signIns();
  await social(people);
  await registry(people);
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error("smoke test crashed:", err.message);
  process.exit(1);
});
