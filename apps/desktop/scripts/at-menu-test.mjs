#!/usr/bin/env node
// The @ menu, two people and two agents, in the real app (docs/plan/at-menu/):
//  1. Ava adds the Planner (Yael), starts a group with Ben, her Noa and Yael, and
//     asks Noa (picked from the @ menu) for a shortlist app.
//  2. The menu: "@" shows People and agents, Apps and Abilities; "@short" narrows
//     them (contains); "@noa:" lists only Noa's abilities.
//  3. Ben moves the app into the conversation and likes an option; Ava keeps it
//     in her side panel. Ava picks the app ("@<its title>") and asks for a change:
//     Noa changes it in place. Both see "Changed by Noa", Ben inline and Ava in
//     her panel, and Ben's like is still there.
//  4. Ben chooses Undo: "Put back by Noa" for both.
//  5. "@Yael change @<app> …": Noa makes the change, and Yael posts no app.
//  6. "@Noa:shortlist …" (the ability, with its hint as ghost text): a new shortlist,
//     on a directed turn (see the crew's turns.jsonl: mode "directed").
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/at-menu-test.mjs http://localhost:8080
// Needs the stack, the API, the crew (with abilities published) and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("at-menu-test.mjs");
const { ava, ben, pace } = args;
const GROUP = `Nice trip ${args.stamp}`;
const FIELD = "Message everyone…";
// An agent's turn can take a few minutes.
const changed = "wait-el:[data-app-changed]@240";
const appRow = "by Noa";
const reply = ["key:Enter", "sent", "sleep:3000", "gone-el:[data-typing]", "sleep:2500"];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  // 1. The Planner too, then a group with Ben, Noa and Yael.
  "go:agent=yael",
  "dialog-click:Add — Free",
  "wait:Who Yael may talk to for you",
  "escape",
  "modal:new-conversation",
  "type:Search friends and agents=Ben",
  `dialog-click:${ben.name}`,
  "type:Search friends and agents=Noa",
  "dialog-click:Noa",
  "type:Search friends and agents=Yael",
  "dialog-click:Yael",
  `type:My next guitar=${GROUP}`,
  "sleep:600",
  "dialog-click:Create conversation",
  "sleep:2500",
  `room:${GROUP}`,
  `wait:${ben.name} joined`,
  // Noa, picked from the menu (a person or agent row), asked for a shortlist app.
  `type:${FIELD}=@no`,
  "at-pick:Noa",
  `append:${FIELD}=make a shortlist app of 4 quiet hotels by the sea in Nice under €300 a night.`,
  ...reply,
  "wait-el:iframe[title]@240",
  "sleep:4000",
  "shot:ava-1-shortlist",
  ...pace,
  // 2. The menu's groups, contains, and the colon.
  `type:${FIELD}=@`,
  "wait-el:[role='group'][aria-label='People and agents']",
  "wait-el:[role='group'][aria-label='Apps']",
  "wait-el:[role='group'][aria-label='Abilities']",
  "shot:ava-2-menu",
  `type:${FIELD}=@short`,
  "wait-el:[data-at='ability']",
  "shot:ava-3-contains",
  `type:${FIELD}=@noa:`,
  "wait-count:[role='listbox'] [data-at='member']=0",
  "wait-count:[role='listbox'] [data-at='app']=0",
  "wait-el:[data-at='ability']",
  "shot:ava-4-noa-abilities",
  "key:Escape",
  `type:${FIELD}=`,
  // 3. Ben has moved it inline (and liked one); Ava picks the app and asks for a change.
  "sleep:20000",
  `type:${FIELD}=@`,
  `at-pick:${appRow}`,
  "wait-el:[data-app-pick-line]",
  `append:${FIELD}=rename it to "Nice by the sea" and add a "Pet friendly" filter`,
  ...reply,
  changed,
  "wait:Changed by Noa",
  "sleep:3000",
  "shot:ava-5-changed-in-her-panel",
  // 4. Ben undoes it.
  "wait:Put back by Noa",
  "sleep:2000",
  "shot:ava-6-put-back",
  // 5. Yael named, Noa's app: Noa changes it; Yael posts no app.
  `type:${FIELD}=@ya`,
  "at-pick:Yael",
  `append:${FIELD}=change `,
  `append:${FIELD}=@`,
  `at-pick:${appRow}`,
  `append:${FIELD}=rename it to "Our Nice shortlist"`,
  ...reply,
  "sleep:30000",
  "wait:Changed by Noa",
  "shot:ava-7-noa-changed-for-yael",
  // 6. The ability: its hint shows until she types.
  `type:${FIELD}=@noa:short`,
  "at-pick:Noa:shortlist",
  "wait-el:[data-ability-hint]",
  "shot:ava-8-ability-hint",
  `append:${FIELD}=quiet hotels by the sea in Porto under €200`,
  "gone-el:[data-ability-hint]",
  ...reply,
  "sleep:20000",
  "shot:ava-9-ability-answer",
  `room-layout:${GROUP}`,
  "state",
];

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  `room:${GROUP}`,
  "join-invites",
  `room:${GROUP}`,
  // 3. Noa's app: he moves it into the conversation and likes the first option.
  "wait-el:iframe[title]@240",
  "sleep:3000",
  "click:App menu",
  "click:Show in the conversation",
  "wait-el:[aria-label='Open in the side panel']",
  "sleep:2000",
  "app-press:Like",
  "sleep:1500",
  "shot:ben-1-inline-liked",
  // Ava's change arrives, where he put it.
  changed,
  "wait:Changed by Noa",
  "wait-el:[aria-label='Open in the side panel']",
  "sleep:3000",
  "shot:ben-2-changed-inline",
  // 4. He undoes it, once Ava has had time to see the change too.
  "sleep:15000",
  "click:Undo",
  "wait:is putting back the previous version",
  "wait:Put back by Noa",
  "sleep:3000",
  "shot:ben-3-put-back",
  // 5. Noa's change for Yael's message reaches him too.
  "sleep:30000",
  "wait:Changed by Noa",
  "shot:ben-4-changed-again",
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/at-menu"), args, benSteps, avaSteps, success: "THE @ MENU WORKED." });
