#!/usr/bin/env node
// Typing shows inside the conversation, and agents stream what they're doing.
//  1. Ben types (without sending): Ava sees his typing bubble in the timeline.
//     He sends: the bubble goes away.
//  2. Ava asks Scout for a shortlist: while Scout works, Ava's app shows its live
//     activity in the bubble ("Thinking", "Building an app · …"), sent end-to-end
//     encrypted and outside the room's history.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/typing-test.mjs http://<your-ip>:8080 [--watch]
//
// Needs the stack, API, gateway (with an LLM key) and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("typing-test.mjs");
const { ava, ben, pace } = args;
const draft = "Let me check my calendar and get back to you";

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "click:Message",
  `type:Message ${ava.name}…=Hi Ava (${args.stamp})`,
  "key:Enter",
  "sent",
  "sleep:6000",
  // Typing without sending, long enough for Ava to see it.
  `type:Message ${ava.name}…=${draft}`,
  "sleep:6000",
  "key:Enter",
  "sent",
  "sleep:2000",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  "wait:Hi Ava",
  "sleep:1500",
  "gone-el:[data-typing]",
  `wait-el:[data-typing^='@']`,
  "sleep:300",
  "shot:ava-1-ben-typing",
  `wait:${draft}`,
  "gone-el:[data-typing]",
  "shot:ava-2-sent",
  // 2. Scout works; its activity streams into the bubble.
  ...pace,
  "room:Scout",
  "type:Message Scout…=Find me 3 electric guitars under $800 for blues. Put them in a shortlist app.",
  "key:Enter",
  "sent",
  "wait-el:[data-activity]",
  "shot:ava-3-scout-activity",
  "activity-log:90000",
  "wait:Open app",
  "gone-el:[data-typing]",
  "sleep:800",
  "shot:ava-4-scout-done",
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/typing"), args, benSteps, avaSteps, success: "TYPING AND AGENT ACTIVITY WORKED." });
