#!/usr/bin/env node
// Whose agent is whose, seen by someone else (two real apps, see lib/duo.mjs):
//  1. Ava adds the Artist as "Frida" (female) and makes a group with Ben and Frida.
//  2. Ben opens Frida's profile: an Artist agent, Ava's, female. Not his, so its
//     type opens the Artist's page in the Agent Store.
//  3. Ben opens Ava's profile: the chats they're both in, and her agents there.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/owner-duo-test.mjs http://localhost:8080 [--watch]
// Needs the stack, API, the crew and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("owner-duo-test.mjs");
const { ava, ben, pace } = args;
const GROUP = `Art club ${args.stamp}`;
const hi = "Ben, meet Frida: she reads Final Art for me.";

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  `room:${GROUP}`,
  "join-invites",
  `room:${GROUP}`,
  `wait:${hi}`,
  "sleep:3000",
  ...pace,
  // 2. Frida's profile, from the conversation's members.
  `click:${GROUP}: members and details`,
  `wait:${ava.name}'s`,
  "shot:ben-1-members",
  "click:Frida's profile",
  "wait:Artist agent",
  `wait:${ava.name}`,
  "wait:Female",
  "wait:Conversations you're both in",
  "sleep:800",
  "shot:ben-2-fridas-profile",
  // Not his: the type opens the Artist in the Agent Store.
  "click:Artist agent",
  "wait:Name your Artist",
  "sleep:800",
  "shot:ben-3-artist-in-store",
  "escape",
  // 3. Ava's profile: the chats they share, and her agents there.
  `room:${GROUP}`,
  "sleep:800",
  `click:${GROUP}: members and details`,
  `click:${ava.name}'s profile`,
  "wait:Chats you're both in",
  `wait:${GROUP}`,
  "wait:Their agents here",
  "wait:Frida",
  "sleep:800",
  "shot:ben-4-avas-profile",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  // 1. Her Artist, named Frida.
  "go:agent=haring",
  "wait:Name your Artist",
  "type:Name for your Artist=Frida",
  "click:Female",
  "sleep:400",
  "dialog-click:Add — Free",
  "sleep:2500",
  "modal:new-conversation",
  "type:Search friends and agents=Ben",
  `dialog-click:${ben.name}`,
  "type:Search friends and agents=Frida",
  "dialog-click:Frida",
  `type:My next guitar=${GROUP}`,
  "sleep:600",
  "dialog-click:Create conversation",
  "sleep:2500",
  `type:Message everyone…=${hi}`,
  "key:Enter",
  "sent",
  "sleep:20000",
  "shot:ava-1-group",
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/owner-duo"), args, benSteps, avaSteps, success: "WHOSE AGENT WORKED." });
