#!/usr/bin/env node
// The ⌘T box between two real apps (see lib/duo.mjs). Ben is Ava's friend and
// they share "Lunch Club"; Ava has visited a local test site. Then Ava presses ⌘T:
//   "Be"   → autocompletes "Ben Okafor", Enter opens their chat
//   "Lun"  → Tab completes "Lunch Club", Enter opens the group
//   "Sco"  → Scout (agent), Enter opens the chat with Scout
//   "loc"  → autocompletes the site from history, Enter opens it
//   "W4" → "Switch to tab" for the open site
//   an address → "Open …" is the top hit
//   ⌘T pressed inside the website still opens the box
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/launcher-test.mjs http://<your-ip>:8080 [--watch]
import { createServer } from "node:http";
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("launcher-test.mjs");
const { ava, ben, pace } = args;
const GROUP = `Lunch Club ${args.stamp}`;
const server = createServer((_req, res) => res.writeHead(200, { "content-type": "text/html" }).end("<title>W4 Test Site</title><h1>W4 Test Site</h1>"));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${server.address().port}/`;
const BOX = "type:Open a person, agent, conversation or website";

/** ⌘T, type, check the autocomplete, then Enter (or Tab first). */
const open = (text, { tab = false } = {}) => [...pace, "key:t", "sleep:300", `${BOX}=${text}`, "sleep:500", "completion", `shot:ava-${text.replace(/\W/g, "")}`, ...(tab ? ["key:Tab", "sleep:200", "completion"] : []), "key:Enter", "sleep:1200", "view"];

const benSteps = [...signUp(ben), ...acceptRequest(), `room:${GROUP}`, "join-invites", "sleep:60000", "state"];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  "modal:new-conversation", // ⌘N; the W4 theme has no button for it
  "type:Search friends and agents=Ben",
  `dialog-click:${ben.name}`,
  `type:Weekend crew=${GROUP}`,
  "dialog-click:Create conversation",
  "sleep:1500",
  // A site in the history, then closed (history only).
  `open-url:${SITE}`,
  "wait:W4 Test Site",
  "sleep:800",
  "context:W4 Test Site", // right-click: a tab (W4 theme) or a sidebar row (Classic)
  "click:Close tab",
  "sleep:500",
  // Empty box: recent conversations and sites.
  "key:t",
  "sleep:600",
  "shot:ava-0-empty",
  "key:Escape",
  ...open("Be"),
  ...open("Lun", { tab: true }),
  ...open("Sco"),
  ...open("loc"),
  "wait:W4 Test Site",
  ...open("W4"),
  // A typed address is the top hit (not opened: Escape).
  "key:t",
  "sleep:300",
  `${BOX}=example.org`,
  "sleep:500",
  "shot:ava-address",
  "key:Escape",
  // ⌘T while the website has the keyboard.
  "view",
  "web-key:t",
  "sleep:600",
  "completion",
  "shot:ava-from-website",
  "key:Escape",
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/launcher"), args, benSteps, avaSteps, success: "THE ⌘T BOX WORKED." });
server.close();
