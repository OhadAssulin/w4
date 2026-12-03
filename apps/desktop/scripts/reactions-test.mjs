#!/usr/bin/env node
// WhatsApp-style reactions and the three themes, with two real apps (lib/duo.mjs).
// Ben says "Shall we plan dinner this week?", Ava answers "Dinner on Thursday?".
// Ava reacts 👍 then ❤️ (one reaction per person: ❤️ replaces 👍); Ben reacts 😂.
// Ava sees one pill "❤️ 😂 2", opens who reacted, takes screenshots in W4, Dark
// and Classic, then picks 🔥 from the full picker (replaces ❤️) and taps it again
// (removes it). A site is open so the desktop tab strip shows.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/reactions-test.mjs http://<lan ip>:8080
import { createServer } from "node:http";
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("reactions-test.mjs");
const { ava, ben } = args;
const ASK = "Shall we plan dinner this week?";
const ANSWER = "Dinner on Thursday?";

const server = createServer((_req, res) =>
  res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>W4 Test Site</title><h1 style='font:20px system-ui'>W4 Test Site</h1>"),
);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${server.address().port}/`;

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "click:Message",
  `type:Message ${ava.name}…=${ASK}`,
  "key:Enter",
  "sent",
  `wait:${ANSWER}`,
  "sleep:6000", // Ava reacts first
  `react:${ASK}=😂`,
  `reactions:${ASK}`,
  "sleep:9000",
  "shot:ben-1-bubbles",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  `wait:${ASK}`,
  `type:Message ${ben.name}…=${ANSWER}`,
  "key:Enter",
  "sent",
  `react:${ASK}=👍`,
  "sleep:1500",
  `reactions:${ASK}`,
  `react:${ASK}=❤️`,
  "sleep:1500",
  `reactions:${ASK}`,
  `wait-el:[aria-label^='2 reactions']`,
  `open-url:${SITE}`,
  "wait:W4 Test Site",
  `room:${ben.name}`,
  "sleep:1200",
  "theme:new",
  "shot:ava-1-new",
  `reactors:${ASK}`,
  "sleep:400",
  "shot:ava-2-who-reacted",
  "key:Escape",
  `react:${ANSWER}=🙏`,
  "sleep:800",
  "theme:dark",
  "sleep:400",
  "shot:ava-3-dark",
  "theme:classic",
  "sleep:400",
  "shot:ava-4-classic",
  "theme:new",
  `react:${ASK}=🔥`,
  "sleep:1500",
  `reactions:${ASK}`,
  `react:${ASK}=🔥`,
  "sleep:1500",
  `reactions:${ASK}`,
  "shot:ava-5-after-remove",
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/reactions"), args, benSteps, avaSteps, success: "REACTIONS WORKED." });
server.close();
