#!/usr/bin/env node
// Calls between two real W4 apps (see lib/duo.mjs), with Chromium's fake
// camera and microphone so real encrypted media flows:
//  1. DM video call: Ava calls, Ben's app rings, he accepts with video; both
//     must receive the other's encrypted audio and video.
//  2. Ava shares her screen; Ben must see it. They hang up.
//  3. Group voice call: Ava makes a group with Ben and starts a call; Ben gets
//     "Join call" (no ring for groups), joins, and audio flows both ways.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/call-test.mjs http://192.168.1.20:8080 [--watch]
//
// Needs the stack, API, LiveKit (pnpm dev:livekit) and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

const args = duoArgs("call-test.mjs");
const { ava, ben, pace } = args;
const hello = `Ben here, call me when you're free (${args.stamp})`;
const GROUP = `Standup ${args.stamp}`;
const groupHi = "Quick voice call?";

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "click:Message",
  `type:Message ${ava.name}…=${hello}`,
  "key:Enter",
  "sent",
  // 1. The DM rings; accept with video.
  "wait:Incoming video call",
  "sleep:800",
  "shot:ben-1-ringing",
  ...pace,
  "click:Accept with video",
  "call-media",
  "sleep:1500",
  "shot:ben-2-video-call",
  // 2. Ava's screen share arrives.
  "wait:Ava's screen",
  "sleep:2000",
  "shot:ben-3-screen-share",
  "call-state",
  // Ava hangs up: a 1:1 call ends for both.
  "wait:Call ended",
  // 3. Group call: no ring, a Join button.
  `room:${GROUP}`,
  "join-invites",
  `room:${GROUP}`,
  `wait:${groupHi}`,
  "wait:Join call",
  "shot:ben-4-join-button",
  ...pace,
  "click:Join call",
  "call-media:audio",
  "sleep:1500",
  "shot:ben-5-group-call",
  "call-state",
  ...pace,
  "click:Leave call",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  `wait:${hello}`,
  ...pace,
  "click:Start a video call",
  "call-media",
  "sleep:1500",
  "shot:ava-1-video-call",
  ...pace,
  "click:Share screen",
  "sleep:4000",
  "shot:ava-2-sharing",
  "call-state",
  ...pace,
  "click:Leave call",
  "sleep:1500",
  // 3. A group with Ben, and a voice call in it.
  "modal:new-conversation", // ⌘N; the W4 theme has no button for it
  "type:Search friends and agents=Ben",
  `dialog-click:${ben.name}`,
  `type:Weekend crew=${GROUP}`,
  "dialog-click:Create conversation",
  "sleep:1500",
  `type:Message everyone…=${groupHi}`,
  "key:Enter",
  "sent",
  "click:Start a voice call",
  "call-media:audio",
  "sleep:1500",
  "shot:ava-3-group-call",
  "call-state",
  "wait:Waiting for others",
  "state",
];

const oneLine = (steps) => steps.map((st) => st.replace(/\s*\n\s*/g, " "));
await runDuo({
  out: join(import.meta.dirname, "../.harness/call-test"),
  args,
  benSteps: oneLine(benSteps),
  avaSteps: oneLine(avaSteps),
  success: "CALLS WORKED: ringing, encrypted video, screen share, group call.",
});
