#!/usr/bin/env node
// Two real Web4 apps, two people, an encrypted DM (see lib/duo.mjs).
// Ava finds Ben by handle and adds him; Ben accepts, opens the DM and says hi;
// Ava reads it and replies; Ben reads the reply. Screenshots of both sides.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/two-people.mjs http://192.168.1.20:8080 [--watch]
//
// Needs the stack, API and gateway running, and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("two-people.mjs");
const { ava, ben, pace, stamp } = args;
const hello = `Hi Ava, it's Ben on the other computer (${stamp})`;
const reply = `Hey Ben! Got it, encrypted and all (${stamp})`;
// Watch mode: a short back-and-forth after the first exchange.
const chat = args.watch
  ? [
      ["ben", "Want to grab lunch on Friday?"],
      ["ava", "Sure! 12:30 works for me 🍜"],
      ["ben", "Great, I'll ask Scout to find a place."],
      ["ava", "Perfect, see you then 👋"],
    ]
  : [];

/** Steps for `who` in the chat: wait for the other side's line, then answer. */
function chatSteps(who, other) {
  return chat.flatMap(([speaker, text]) =>
    speaker === who ? [...pace, `type:Message ${other.name}…=${text}`, "key:Enter", "sent"] : [`wait:${text}`],
  );
}

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "shot:ben-1-friends",
  "click:Message",
  ...pace,
  `type:Message ${ava.name}…=${hello}`,
  "key:Enter",
  "sent",
  `wait:${reply}`,
  ...chatSteps("ben", ava),
  "sleep:1000",
  "shot:ben-2-conversation",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  "shot:ava-1-request-sent",
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  `wait:${hello}`,
  ...pace,
  `type:Message ${ben.name}…=${reply}`,
  "key:Enter",
  "sent",
  ...chatSteps("ava", ben),
  "sleep:2500",
  "shot:ava-2-conversation",
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/two-people"), args, benSteps, avaSteps, success: "BOTH SIDES TALKED." });
