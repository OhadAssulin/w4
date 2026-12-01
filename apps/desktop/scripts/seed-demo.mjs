// Seeds a realistic Web4 workspace for the harness user: friends who chat in
// end-to-end encrypted rooms, and real Web4 agents (via the agent gateway)
// asked to help. Usage: node scripts/seed-demo.mjs <me-email>
import { api, sendText, sleep, startPeer, timeline, waitFor } from "./lib/peers.mjs";
import { identity } from "./lib/identities.mjs";

const meEmail = process.argv[2];
if (!meEmail) throw new Error("usage: seed-demo.mjs <me-email>");
const SERVER = "w4.local";
const AGENT = { scout: `@agent-scout:${SERVER}`, glory: `@agent-glory:${SERVER}`, quantum: `@agent-quantum-analyst:${SERVER}`, cartwise: `@agent-cartwise:${SERVER}` };
const PEOPLE = {
  maya: { name: "Maya", handle: "maya" },
  dani: { name: "Dani Roth", handle: "dani" },
  noa: { name: "Noa", handle: "noa" },
  leo: { name: "Leo", handle: "leo" },
  neta: { name: "Neta", handle: "neta" },
  mom: { name: "Mom", handle: "mom.home" },
};
const W4_PL = { "m.room.power_levels": 100, "m.room.encryption": 100, "m.room.history_visibility": 100, "m.room.join_rules": 100, "w4.room": 0, "w4.agent.mode": 0, "w4.agent.capabilities": 0, "w4.mandate": 0, "m.room.name": 0 };
const log = (...a) => console.log("[seed]", ...a);

async function person(key) {
  const p = PEOPLE[key];
  const id = await identity(`${key}@example.com`);
  const client = await startPeer(id);
  await client.setDisplayName(p.name);
  await api(id.accessToken).patch("/me", { displayName: p.name, handle: p.handle }).catch(() => undefined);
  client.on("RoomMember.membership", (_e, m) => m.userId === id.userId && m.membership === "invite" && client.joinRoom(m.roomId).catch(() => undefined));
  return { ...p, key, id, client, userId: id.userId };
}

async function createRoom(me, { name, icon, kind, invite, direct = false, modes = {} }) {
  const { room_id } = await me.client.createRoom({
    name: direct ? undefined : name,
    is_direct: direct,
    preset: direct ? "trusted_private_chat" : "private_chat",
    invite,
    initial_state: [
      { type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } },
      { type: "w4.room", state_key: "", content: { kind, icon } },
      ...Object.entries(modes).map(([agent, mode]) => ({ type: "w4.agent.mode", state_key: agent.replace(/^@/, ""), content: { mode, setBy: me.userId } })),
    ],
    power_level_content_override: { events: W4_PL, invite: 0 },
  });
  await waitFor(() => invite.every((u) => me.client.getRoom(room_id)?.getMember(u)?.membership === "join"), 90_000);
  log(`room ${name} ready`);
  return room_id;
}

async function say(who, roomId, text, mentions = []) {
  await sendText(who.client, roomId, text, mentions);
  await sleep(700);
}

async function awaitAgent(me, roomId, agent, kinds = ["text"], timeout = 240_000) {
  const started = Date.now();
  const done = await waitFor(() => {
    const evs = timeline(me.client, roomId).filter((e) => e.sender === agent);
    const app = evs.some((e) => e.content.msgtype === "w4.app");
    const text = evs.some((e) => e.type === "m.room.message" && e.content.msgtype !== "w4.app");
    return (!kinds.includes("app") || app) && (!kinds.includes("text") || text);
  }, timeout, 1000);
  log(`${agent} ${done ? "replied" : "did not reply"} in ${roomId} (${Math.round((Date.now() - started) / 1000)}s)`);
  return Boolean(done);
}

async function main() {
  const meId = await identity(meEmail, "Web4 CLI (seed)");
  const me = { id: meId, userId: meId.userId, client: await startPeer(meId) };
  log("me", me.userId);
  const ppl = {};
  for (const key of Object.keys(PEOPLE)) ppl[key] = await person(key);
  // Friendships (real API): everyone sends me a request, I accept.
  for (const p of Object.values(ppl)) await api(p.id.accessToken).post("/friends/requests", { userId: me.userId }).catch(() => undefined);
  const { incoming } = await api(me.id.accessToken).get("/friends/requests");
  for (const r of incoming) await api(me.id.accessToken).post(`/friends/requests/${r.id}/accept`).catch(() => undefined);
  log(`friends: ${incoming.length} accepted`);

  const dm = async (p) => {
    const roomId = await createRoom(me, { name: p.name, icon: "message-circle", kind: "dm", invite: [p.userId], direct: true });
    await api(me.id.accessToken).put(`/friends/${encodeURIComponent(p.userId)}/dm`, { roomId }).catch(() => undefined);
    return roomId;
  };
  const direct = {};
  const dani = await dm(ppl.dani);
  direct[ppl.dani.userId] = [dani];
  await say(ppl.dani, dani, "Want to try out that new guitar this weekend?");
  const mom = await dm(ppl.mom);
  direct[ppl.mom.userId] = [mom];
  await say(ppl.mom, mom, "Are you coming on Sunday? Grandpa asked about you.");
  await say(me, mom, "Of course. I'll bring breakfast.");
  await me.client.setAccountData("m.direct", { ...(me.client.getAccountData("m.direct")?.getContent() ?? {}), ...direct });

  const tv = await createRoom(me, { name: "TV shortlist", icon: "tv", kind: "group", invite: [ppl.maya.userId] });
  await say(me, tv, "We should finally replace the living room TV. OLED or something brighter?");
  await say(ppl.maya, tv, "Glare during the day is the big thing.");

  const crew = await createRoom(me, { name: "Weekend crew", icon: "users", kind: "group", invite: [ppl.maya.userId, ppl.noa.userId, ppl.leo.userId, ppl.dani.userId, AGENT.glory] });
  await say(ppl.maya, crew, "Breakfast on Saturday? Somewhere central with outdoor seats.");
  await say(ppl.noa, crew, "Vegan options, please!");
  await say(ppl.leo, crew, "I need to be home before 11:30.");
  await say(ppl.dani, crew, "I can arrive after 9:15. Somewhere with parking would help.");
  await say(me, crew, "@Glory can you turn this into a plan we can all vote on?", [AGENT.glory]);
  await awaitAgent(me, crew, AGENT.glory, ["app"]);

  const quantum = await createRoom(me, { name: "Quantum Weekly", icon: "newspaper", kind: "activity", invite: [AGENT.scout, AGENT.quantum] });
  await say(me, quantum, "@Scout Build my weekly Quantum news briefing, covering research, developer tools and startups. Spend up to $20 a month on useful content and specialist analysis. Do not start new subscriptions without asking me.", [AGENT.scout]);
  await awaitAgent(me, quantum, AGENT.scout, ["text"]);

  const trip = await createRoom(me, { name: "Next Trip", icon: "plane", kind: "group", invite: [ppl.neta.userId] });
  await say(me, trip, "Lisbon in May? Three days in the city to start.");
  await say(ppl.neta, trip, "And a week by the beach!");

  const portfolio = await createRoom(me, { name: "Portfolio review", icon: "chart-column", kind: "activity", invite: [AGENT.scout] });
  await say(me, portfolio, "How is my portfolio doing, and what drove the result?");
  await awaitAgent(me, portfolio, AGENT.scout, ["text"], 120_000);

  const guitar = await createRoom(me, { name: "My next guitar", icon: "guitar", kind: "activity", invite: [ppl.maya.userId] });
  await say(me, guitar, "I'm looking for a new electric guitar. Blues and rock, under around $1,200. Something I'll want to pick up every day.");
  await say(ppl.maya, guitar, "Something with a little soul. Let's find one that feels like you.");
  await me.client.invite(guitar, AGENT.scout);
  await waitFor(() => me.client.getRoom(guitar)?.getMember(AGENT.scout)?.membership === "join", 60_000);
  await say(me, guitar, "@Scout can you find a few good fits? A quick comparison app we can both use would help.", [AGENT.scout]);
  await awaitAgent(me, guitar, AGENT.scout, ["app"]);
  // Cartwise (shopping, may request approvals and record simulated spends) joins to help buy.
  await me.client.invite(guitar, AGENT.cartwise);
  await waitFor(() => me.client.getRoom(guitar)?.getMember(AGENT.cartwise)?.membership === "join", 60_000);

  const sidebar = me.client.getAccountData("w4.sidebar")?.getContent() ?? {};
  await me.client.setAccountData("w4.sidebar", { pinned: [guitar, trip, portfolio], workspaces: sidebar.workspaces ?? {}, archived: [] });
  log("done");
  for (const c of [me, ...Object.values(ppl)]) c.client.stopClient();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
