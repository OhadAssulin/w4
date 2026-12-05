#!/usr/bin/env node
// Room layouts on a phone (the real app: iPhone Simulator or Android emulator):
// one area at a time, as tabs; editing is a list. In the conversation with Noa:
//  1. Edit layout: add a "Budget" topic and a website; Done.
//  2. The areas are tabs: the conversation, the topic, the website (its page drawn
//     in the tab, the editor's address bar on it).
//  3. Reorder: Budget first.
//   node apps/mobile/scripts/layout-phone-test.mjs [iphone|android]
// Needs the stack, API, the crew, EMAIL_SIGNIN=direct and a booted Simulator / emulator.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ANDROID = process.argv[2] === "android";
const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, `.harness/layout-${ANDROID ? "android" : "iphone"}`);
mkdirSync(OUT, { recursive: true });

const site = createServer((_q, r) => r.writeHead(200, { "content-type": "text/html" }).end("<title>Phone layout site</title><meta name=viewport content='width=device-width'><body style='font:20px system-ui;padding:20px'><h1>Phone layout site</h1><p>In a room layout's tab.</p>"));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;
const HOST = `localhost:${site.address().port}`;

const s = Date.now().toString(36).slice(-5);
const steps = [
  ...signUp({ name: "Ava Stone", handle: `avl_${s}`, email: `ava.layout.${s}@example.com` }),
  "room:Noa",
  "wait:Hi, I'm Noa",
  "sleep:800",
  // 1. The list editor: a topic and a website.
  "click:Edit layout",
  "wait:Editing the layout",
  "click:Add an area",
  "type:Topic name=Budget",
  "dialog-click:Create topic",
  "gone-el:[aria-label='What this area shows']",
  "wait-el:[aria-label='Areas in this layout']",
  "click:Add an area",
  `type:Website address=${SITE}`,
  "dialog-click:Show website",
  "gone-el:[aria-label='What this area shows']",
  `wait:${HOST}`,
  "sleep:800",
  "shot:1-list-editor",
  "click:Done",
  "wait:Layout saved",
  "wait-layout:Noa=chat,chat,website",
  // 2. Tabs, one area at a time.
  "wait-el:[role='tablist']",
  "sleep:1000",
  "shot:2-tabs-conversation",
  "click:Budget",
  "wait:No replies yet",
  "sleep:800",
  "shot:3-tab-topic",
  `click:${HOST}`,
  "wait:Everyone here follows you",
  "sleep:3500",
  "shot:4-tab-website",
  // 3. Budget first.
  "click:Edit layout",
  "wait:Editing the layout",
  "click:Move Budget up",
  "sleep:400",
  "click:Done",
  "wait:Layout saved",
  "wait-layout:Noa=chat,chat,website",
  "sleep:1200",
  "shot:5-reordered",
  "room-layout:Noa",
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
