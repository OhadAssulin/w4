#!/usr/bin/env node
// An agent arranging a conversation's layout with the SDK's layout tools (the crew's
// Noa, a real model), and the headers an editor shows or hides. In the chat with Noa:
//  1. You let Noa edit the layout (members list), and ask for a website next to the
//     chat without its address bar: Noa starts a layout, the page fills its area.
//     No "Conversation" title over the chat either.
//  2. Noa starts a "Budget" topic below the website.
//  3. You (an editor) show the website's header again from Edit layout.
//  4. Noa puts the room back to just the conversation.
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/layout-agent-test.mjs
// Needs the stack, API, the crew (restarted after SDK changes) and EMAIL_SIGNIN=direct.
import { createServer } from "node:http";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { runSolo } from "./lib/solo.mjs";

const OUT = join(import.meta.dirname, "../.harness/layout-agent");
const s = Date.now().toString(36).slice(-5);
const site = createServer((_q, r) =>
  r.writeHead(200, { "content-type": "text/html" }).end("<title>Agent layout site</title><body style='font:22px system-ui;padding:24px;background:#f4f7ff'><h1>Agent layout site</h1><p>Placed by Noa.</p>"),
);
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;
const HOST = `localhost:${site.address().port}`;
const say = (text) => [`type:Message Noa…=${text}`, "key:Enter", "sent"];

const steps = [
  ...signUp({ name: "Ava Stone", handle: `ala_${s}`, email: `ava.agentlayout.${s}@example.com` }),
  "room:Noa",
  "wait:Hi, I'm Noa",
  "sleep:1000",
  // 1. Noa may edit the layout; a website beside the chat, no address bar.
  "click:Noa: members and details",
  "wait-el:[role='dialog'][aria-label='People in this conversation']",
  "click:Noa can edit the layout",
  "wait:Noa can change the layout now",
  "key:Escape",
  "wait-editor:Noa=yes",
  ...say(`Please show ${SITE} next to our chat, without its address bar.`),
  "wait-layout:Noa=chat,website",
  "wait-hidden:Noa=website",
  "area-wait:1|Agent layout site",
  "gone-el:[aria-label^='Address for']",
  "gone-el:[aria-label='Conversation area'] > div.h-9",
  "gone-el:[data-typing]",
  "sleep:2500",
  "shot:1-noa-added-the-website",
  // 2. A topic below the website.
  ...say("Now start a topic called Budget below the website."),
  "wait-layout:Noa=chat,website,chat",
  "wait:Budget",
  "gone-el:[data-typing]",
  "sleep:2500",
  "shot:2-noa-added-a-topic",
  // 3. The editor shows the website's header again.
  "click:Edit layout",
  "wait:Editing the layout",
  `click:Show the header of ${HOST}`,
  "click:Done",
  "wait:Layout saved",
  "wait-hidden:Noa=none",
  `wait-el:[aria-label='Address for ${HOST}']`,
  "sleep:2000",
  "shot:3-header-back",
  // 4. Back to just the conversation.
  ...say("Thanks! Put the room back to just our chat."),
  "wait-layout:Noa=",
  "gone-el:[data-typing]",
  "sleep:1500",
  "shot:4-noa-cleared-it",
  "room-layout:Noa",
  "state",
];

const { failed } = await runSolo({ name: "layout-agent", steps, out: OUT, userData: join(OUT, "userdata"), tag: "[layout-agent]" });
site.close();
console.log(failed ? "[layout-agent] FAILED" : `[layout-agent] PASS: Noa arranged the layout. Screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
