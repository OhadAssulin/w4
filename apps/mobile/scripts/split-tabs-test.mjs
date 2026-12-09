#!/usr/bin/env node
// A phone's split view and its tab switcher (the real app: iPhone Simulator or Android
// emulator). In the conversation with Noa:
//  1. Noa's app arrives: the app on top, the chat under it, half and half.
//  2. App full screen (the latest message in a strip under it), then both again.
//  3. Chat full screen (the app's name in a strip over it), then both again.
//  4. Dragging the bar: a smaller app; down to the bottom, the app full screen.
//     Back: both again; Back again: the list (Android: its back gesture too).
//  5. A website, then the tab switcher from its header: the website first (used last),
//     Noa next; swipe to Noa and tap it. From the list, its button too: Noa first.
//   node apps/mobile/scripts/split-tabs-test.mjs [iphone|android]
// Needs the stack, API, the crew, EMAIL_SIGNIN=direct and a booted Simulator / emulator.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ANDROID = process.argv[2] === "android";
const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, `.harness/split-tabs-${ANDROID ? "android" : "iphone"}`);
mkdirSync(OUT, { recursive: true });

const site = createServer((_q, r) => r.writeHead(200, { "content-type": "text/html" }).end("<title>Split test site</title><meta name=viewport content='width=device-width'><body style='font:20px system-ui;padding:20px'><h1>Split test site</h1><p>A website among the tabs.</p>"));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;

const s = Date.now().toString(36).slice(-5);
const steps = [
  ...signUp({ name: "Ava Stone", handle: `avs_${s}`, email: `ava.split.${s}@example.com` }),
  "room:Noa",
  "sleep:800",
  "type:Message Noa…=Find me 3 running shoes under $150. Put them in a shortlist app.",
  "key:Enter",
  "sent",
  "activity-log:90000",
  "wait-el:iframe[title]",
  // 1. Half and half.
  "wait-el:[data-phone-split='split']",
  "wait-el:[data-phone-app='split']",
  "sleep:3000",
  "phone-split",
  "shot:1-split",
  // 2. The app full screen, the chat waiting under it.
  "click:App full screen",
  "wait-el:[data-phone-split='app']",
  "sleep:800",
  "phone-split",
  "shot:2-app-full-screen",
  "click:Show the chat with the app",
  "wait-el:[data-phone-split='split']",
  // 3. The chat full screen, the app over it.
  "click:Chat full screen",
  "wait-el:[data-phone-split='chat']",
  "sleep:800",
  "phone-split",
  "shot:3-chat-full-screen",
  "click-el:[data-phone-split='chat'] button",
  "wait-el:[data-phone-split='split']",
  // 4. Dragging the bar.
  "drag-phone-split:0.3",
  "wait-el:[data-phone-split='split']",
  "sleep:600",
  "shot:4-dragged-smaller",
  "drag-phone-split:0.95",
  "wait-el:[data-phone-split='app']",
  // Android's back gesture: the app and the chat again.
  ...(ANDROID ? ["host:back", "wait-el:[data-phone-split='split']", "click:App full screen", "wait-el:[data-phone-split='app']"] : []),
  "click:Back",
  "wait-el:[data-phone-split='split']",
  "phone-split",
  "click:Back",
  "wait-view:home",
  // 5. Another tab, then the switcher.
  `open-url:${SITE}`,
  "wait:Split test site",
  "sleep:2000",
  "click-el:[data-tabs-button]",
  "wait-el:[role='dialog'][aria-label='Open tabs']",
  "sleep:1000",
  "switcher-cards",
  "wait-el:[role='list'] > [data-tab-card]:nth-child(2)[data-tab-card^='site:']",
  "shot:5-switcher",
  "switcher-swipe:1",
  "shot:6-switcher-swiped",
  "click-el:[data-tab-card][data-front] button",
  "wait-view:room",
  "wait-el:[data-phone-split='split']",
  "sleep:1500",
  "shot:7-back-in-noa",
  "go:home",
  "sleep:600",
  "shot:8-list",
  "click-el:[data-tabs-button]",
  "wait-el:[role='dialog'][aria-label='Open tabs']",
  "sleep:800",
  "switcher-cards",
  "wait-el:[role='list'] > [data-tab-card]:nth-child(2)[data-tab-card^='!']",
  "shot:9-switcher-from-list",
  // Android's back gesture closes it, as Done does.
  ...(ANDROID ? ["host:back", "gone-el:[aria-label='Open tabs']", "host:foreground=w4", "click-el:[data-tabs-button]", "wait-el:[role='dialog'][aria-label='Open tabs']"] : []),
  "click:Done",
  "gone-el:[aria-label='Open tabs']",
  "state",
];

const file = join(OUT, "steps.json");
writeFileSync(file, JSON.stringify(steps));
const harness = ANDROID ? ["android-harness.mjs", "W4_ANDROID_OUT"] : ["ios-harness.mjs", "W4_IOS_OUT"];
const child = spawn("node", [join(ROOT, "scripts", harness[0]), file], { env: { ...process.env, [harness[1]]: OUT }, stdio: "inherit" });
child.on("exit", (code) => {
  site.close();
  process.exit(code ?? 1);
});
