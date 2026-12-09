#!/usr/bin/env node
// Editing and deleting your own messages, and profiles from the members list, with
// two real apps (lib/duo.mjs). In Ava and Ben's conversation:
//  1. Ava right-clicks her "Lunch at noon?" and edits it: Ben sees the new text, "Edited" by its time.
//  2. Ava deletes "Oops, wrong chat" from its hover menu: asked first ("No" keeps it,
//     "Yes" deletes it); Ben sees "This message was deleted".
//  3. ⌘↑ in Ava's empty composer edits her last message (↑ alone brings it back to send).
//  4. In a thread: Ava edits her reply there.
//  5. Ben opens the members list (the conversation's name) and right-clicks Ava: her
//     profile in a popup; Ava right-clicks herself: her own profile.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/message-edit-test.mjs http://<lan ip>:8080
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("message-edit-test.mjs");
const { ava, ben } = args;
const HELLO = "Hello from Ben";
const LUNCH = "Lunch at noon?";
const LUNCH_EDITED = "Lunch at 1pm instead?";
const OOPS = "Oops, wrong chat";
const TYPO = "See you tmorow";
const FIXED = "See you tomorrow";
const IN_THREAD = "Bring the menu";
const IN_THREAD_EDITED = "Bring the menu and the receipts";
const composer = (to) => `Message ${to.name}…`;

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "click:Message",
  `type:${composer(ava)}=${HELLO}`,
  "key:Enter",
  "sent",
  `wait:${LUNCH_EDITED}`,
  "wait:Edited ",
  "wait:This message was deleted",
  `gone:${OOPS}`,
  `wait:${FIXED}`,
  `gone:${TYPO}`,
  "sleep:1500",
  "shot:ben-1-edited-and-deleted",
  // The participants: the conversation's name opens them; right-click Ava for her profile.
  `click:${ava.name}: members and details`,
  "wait-el:[role='dialog'][aria-label='People in this conversation']",
  `context:${ava.name}'s profile`,
  `wait-el:[role='dialog'][aria-label="${ava.name}'s profile"]`,
  "wait:Chats you're both in",
  "sleep:600",
  "shot:ben-2-profile-from-members",
  "key:Escape",
  `gone-el:[role='dialog'][aria-label="${ava.name}'s profile"]`,
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  `wait:${HELLO}`,
  // 1. Right-click: the message's menu at the cursor; Edit.
  `type:${composer(ben)}=${LUNCH}`,
  "key:Enter",
  "sent",
  `msg-context:${LUNCH}`,
  "wait-el:[role='menu']",
  "sleep:300",
  "shot:ava-1-right-click-menu",
  "click-in:[role='menu']|Edit",
  "wait:Editing your message",
  `input-value:${composer(ben)}`,
  `type:${composer(ben)}=${LUNCH_EDITED}`,
  "key:Enter",
  "wait:Edited ",
  `gone:${LUNCH}`,
  // 2. Delete from the hover menu: it asks first.
  `type:${composer(ben)}=${OOPS}`,
  "key:Enter",
  "sent",
  "confirm:no",
  `msg-more:${OOPS}`,
  "click-in:[role='menu']|Delete",
  "sleep:1500",
  `wait:${OOPS}`,
  "confirm:yes",
  `msg-more:${OOPS}`,
  "click-in:[role='menu']|Delete",
  "wait:This message was deleted",
  `gone:${OOPS}`,
  // 3. ⌘↑ in the empty composer: edit the last message (↑ alone brings it back to send again).
  `type:${composer(ben)}=${TYPO}`,
  "key:Enter",
  "sent",
  "key:Meta+ArrowUp",
  "wait:Editing your message",
  `wait-value:${composer(ben)}=${TYPO}`,
  `type:${composer(ben)}=${FIXED}`,
  "key:Enter",
  `wait:${FIXED}`,
  `gone:${TYPO}`,
  "sleep:800",
  "shot:ava-2-edited-and-deleted",
  // 4. In a thread.
  `msg-context:${LUNCH_EDITED}`,
  "click-in:[role='menu']|Start a thread",
  "wait-el:[placeholder='Reply in thread…']",
  `type:Reply in thread…=${IN_THREAD}`,
  "key:Enter",
  "sent",
  `wait:${IN_THREAD}`,
  `msg-more:${IN_THREAD}`,
  "click-in:[role='menu']|Edit",
  `wait-value:Reply in thread…=${IN_THREAD}`,
  `type:Reply in thread…=${IN_THREAD_EDITED}`,
  "key:Enter",
  `wait:${IN_THREAD_EDITED}`,
  "sleep:800",
  "shot:ava-3-thread-edit",
  "key:Escape",
  // 5. Her own row in the members list.
  `click:${ben.name}: members and details`,
  "wait-el:[role='dialog'][aria-label='People in this conversation']",
  "context:Your profile",
  `wait-el:[role='dialog'][aria-label="${ava.name}'s profile"]`,
  "wait:Edit your profile",
  "sleep:600",
  "shot:ava-4-own-profile",
  "key:Escape",
  // Time for Ben to see it all.
  "sleep:20000",
  "state",
];

await runDuo({ out: join(import.meta.dirname, "../.harness/message-edit"), args, benSteps, avaSteps, success: "EDIT, DELETE AND PROFILES WORKED." });
