#!/usr/bin/env node
// Call history and device choice between two real Web4 apps (see lib/duo.mjs):
//  1. Missed call: Ava video-calls Ben, he doesn't answer, she hangs up.
//     Ben's timeline: "Missed video call"; Ava's: "No answer".
//  2. Call back: Ben clicks "Call back"; Ava's app rings, she answers, media
//     flows; Ben hangs up. Both timelines: "Video call · <duration>".
//  3. Decline: Ava calls again, Ben declines; her call ends; both see it.
//  4. Devices: Ava picks the second fake camera and mic in Settings → Calls; a
//     new call uses them, and the in-call menu switches the camera back.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/call-extras-test.mjs http://<your-ip>:8080 [--watch]
//
// Needs the stack, API, LiveKit (pnpm dev:livekit) and EMAIL_SIGNIN=direct.
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";

process.env.W4_FAKE_MEDIA = "device-count=2"; // two fake cameras for step 4
const args = duoArgs("call-extras-test.mjs");
const { ava, ben, pace } = args;
const hello = `Ben here (${args.stamp})`;

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "click:Message",
  `type:Message ${ava.name}…=${hello}`,
  "key:Enter",
  "sent",
  // 1. Ava rings; Ben lets it go.
  "wait:Incoming video call",
  "wait:Missed video call",
  "sleep:800",
  "shot:ben-1-missed",
  // 2. Call back, talk, hang up.
  ...pace,
  "click:Call back",
  "call-media",
  "sleep:4000",
  "click:Leave call",
  "timeline-calls:answered",
  "sleep:800",
  "shot:ben-2-history",
  // 3. Ava calls again; Ben declines.
  "wait:Incoming video call",
  ...pace,
  "click:Decline",
  "wait:You declined",
  "sleep:800",
  "shot:ben-3-declined",
  "timeline-calls",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  ...sendRequest(ben),
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  `wait:${hello}`,
  // 1. Nobody answers.
  "click:Start a video call",
  "sleep:5000",
  "click:Leave call",
  "wait:No answer",
  "sleep:800",
  "shot:ava-1-no-answer",
  // 2. Ben calls back.
  "wait:Incoming video call",
  ...pace,
  "click:Accept with video",
  "call-media",
  "wait:Call ended",
  "timeline-calls:answered",
  "sleep:800",
  "shot:ava-2-history",
  // 3. Ben declines this one: the call ends for Ava too.
  "click:Start a video call",
  "wait:declined the video call",
  "sleep:1500",
  "shot:ava-3-declined",
  "call-state",
  // 4. Devices.
  "go:settings=calls",
  "sleep:2000",
  "select:Camera=fake_device_1",
  "select:Microphone=Fake Audio Input 2",
  "sleep:1500",
  "shot:ava-4-settings",
  `room:${ben.name}`,
  "click:Start a voice call",
  "sleep:4000",
  "call-state",
  "click:Choose camera",
  "sleep:600",
  "shot:ava-5-camera-menu",
  "click:fake_device_0",
  "sleep:1500",
  "call-state",
  "click:Leave call",
  "state",
];

await runDuo({
  out: join(import.meta.dirname, "../.harness/call-extras"),
  args,
  benSteps,
  avaSteps,
  success: "CALL HISTORY AND DEVICES WORKED.",
});
