#!/usr/bin/env node
// Room layouts, two people and an agent, in the real app (docs/plan/room-layouts.md):
//  1. Ava starts a group with Ben and her Noa, and splits it: the conversation,
//     a "Budget" topic below it, a website beside them. Done: everyone sees it.
//  2. Ben sees the same layout and can't edit it (no Edit layout; who can, on hover),
//     resizes it for himself only (Reset sizes). The website
//     follows Ava: she moves it to another page and his view goes there; his own
//     click on a link doesn't move it (he's offered a tab of his own).
//  3. Ava lets Ben edit the layout (members list); he turns the topic area into
//     a new "Venue" topic (then renames it "Venues"), and leads the website now.
//  4. Ava lets her Noa edit it too and asks for an app: Noa puts it in the layout.
//  5. Ava takes Ben's permission back: Edit layout is gone for him.
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/room-layout-test.mjs http://localhost:8080
// Needs the stack, API, the crew and EMAIL_SIGNIN=direct.
import { createServer } from "node:http";
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("room-layout-test.mjs");
const { ava, ben, pace } = args;
const GROUP = `Planning ${args.stamp}`;
const page = (title, href) => `<title>${title}</title><body style="font:20px system-ui;padding:24px"><h1>${title}</h1><p><a href="${href}">Somewhere else</a></p>`;
const site = createServer((q, r) => r.writeHead(200, { "content-type": "text/html" }).end(q.url?.startsWith("/two") ? page("Page two", "/three") : q.url?.startsWith("/three") ? page("Page three", "/") : page("Layout site", "/two")));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;
const members = `click:${GROUP}: members and details`;

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  // 1. A group with Ben and her Noa, split into three areas.
  "modal:new-conversation",
  "type:Search friends and agents=Ben",
  `dialog-click:${ben.name}`,
  "type:Search friends and agents=Noa",
  "dialog-click:Noa",
  `type:My next guitar=${GROUP}`,
  "sleep:600",
  "dialog-click:Create conversation",
  "sleep:2500",
  `room:${GROUP}`,
  `wait:${ben.name} joined`,
  "click:Edit layout",
  "wait:Editing the layout",
  "click:Split Conversation right",
  `type:Website address=${SITE}`,
  "dialog-click:Show website",
  "sleep:1200",
  "click:Split Conversation down",
  "type:Topic name=Budget",
  "dialog-click:Create topic",
  "sleep:1500",
  "shot:ava-1-editing",
  "confirm:yes",
  "click:Done",
  "wait:Layout saved",
  `wait-layout:${GROUP}=chat,chat,website`,
  "area-wait:1|Layout site",
  "sleep:1500",
  "shot:ava-2-layout",
  ...pace,
  // 2. She takes the website to another page: everyone follows.
  "sleep:6000",
  "area-web-js:1|document.querySelector('a').click(); return 'clicked'",
  "area-wait:1|Page two",
  "wait:Everyone here follows you",
  "sleep:8000",
  // 3. Ben may edit the layout now.
  members,
  `click:${ben.name} can edit the layout`,
  `wait:${ben.name} can change the layout now`,
  "key:Escape",
  "wait:Venue",
  "wait:Topic: Venues",
  `wait-layout:${GROUP}=chat,chat,website`,
  "sleep:1500",
  "shot:ava-3-after-ben",
  // 4. So may Noa, and she places the app she makes.
  members,
  "click:Noa can edit the layout",
  "wait:Noa can change the layout now",
  "key:Escape",
  "sleep:1500",
  "type:Message everyone…=Noa, make a small shortlist app of 3 vegetarian restaurants in Lisbon for us.",
  "key:Enter",
  "sent",
  `wait-layout:${GROUP}=chat,chat,website,app`,
  "sleep:4000",
  "shot:ava-4-noa-placed-her-app",
  // 5. Ben's permission, back.
  "sleep:8000",
  members,
  `click:${ben.name} can edit the layout`,
  `wait:${ben.name} can't change the layout anymore`,
  "key:Escape",
  "sleep:3000",
  `room-layout:${GROUP}`,
  "state",
];

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  `room:${GROUP}`,
  "join-invites",
  `room:${GROUP}`,
  // 2. The same layout, his to look at, not to change.
  `wait-layout:${GROUP}=chat,chat,website`,
  `wait-editor:${GROUP}=no`,
  "gone-el:[aria-label='Edit layout']",
  `wait:Following ${ava.name}`,
  "wait:Budget",
  "area-wait:1|Layout site",
  "sleep:1500",
  "shot:ben-1-same-layout",
  // Who can change it, on hover; and his own sizes (the room's stay as Ava set them).
  `wait-el:[aria-label='Only ${ava.name} can change the layout']`,
  "drag-divider:1=-140",
  "wait-el:[aria-label='Reset sizes']",
  "sleep:600",
  "shot:ben-1b-his-own-sizes",
  "click:Reset sizes",
  "gone-el:[aria-label='Reset sizes']",
  // Ava moved it: his view follows.
  "area-wait:1|Page two",
  "sleep:1200",
  "shot:ben-2-followed",
  // His own click doesn't move it; he's offered a tab of his own.
  "area-web-js:1|document.querySelector('a').click(); return 'clicked'",
  "wait:in a tab of your own",
  "sleep:1500",
  "area-wait:1|Page two",
  "shot:ben-3-offered-own-tab",
  "click:Not now",
  // 3. Ava let him: he changes the topic area, and leads the website now.
  `wait-editor:${GROUP}=yes`,
  "wait-el:[aria-label='Edit layout']",
  "click:Edit layout",
  "wait:Editing the layout",
  "click:Change what Budget shows",
  "type:Topic name=Venue",
  "dialog-click:Create topic",
  "sleep:1500",
  // (Asked only if someone changed the layout meanwhile: yes, replace it.)
  "confirm:yes",
  "click:Done",
  "wait:Layout saved",
  "wait:Everyone here follows you",
  "sleep:1500",
  "shot:ben-4-he-edited",
  // He started that topic, so he can rename it (an edit of its opening notice); Cancel leaves the layout as it is.
  "click:Edit layout",
  "wait:Editing the layout",
  "click:Change what Venue shows",
  "type:New name for this topic=Venues",
  "dialog-click:Rename topic",
  "gone-el:[aria-label='What this area shows']",
  "click:Cancel",
  "gone-el:[aria-label='Editing the layout']",
  "wait:Topic: Venues",
  // 4. Noa's app arrives in the layout.
  `wait-layout:${GROUP}=chat,chat,website,app`,
  "sleep:4000",
  "shot:ben-5-noas-app",
  // 5. Back to following.
  `wait-editor:${GROUP}=no`,
  "gone-el:[aria-label='Edit layout']",
  `wait:Following`,
  "sleep:1200",
  "shot:ben-6-permission-back",
  `room-layout:${GROUP}`,
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/room-layout"), args, benSteps, avaSteps, success: "ROOM LAYOUTS WORKED." });
site.close();
