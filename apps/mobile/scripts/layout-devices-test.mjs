#!/usr/bin/env node
// One room's layout on the Mac, the iPhone and Android (the real apps): the Mac
// splits the conversation with Noa into the conversation, a "Budget" topic and a
// website; the phones, signed in to the same account as new devices (recovery
// key), show those areas as tabs, the topic by its name and the website's page.
//   pnpm --filter @w4/desktop build && node apps/mobile/scripts/layout-devices-test.mjs
// Needs the stack, API, the crew, EMAIL_SIGNIN=direct, a booted Simulator and an
// Android emulator (android-harness.mjs boots one if none is running).
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "../../desktop/scripts/harness-steps.mjs";
import { failures, mac, phone, recoveryKeyFrom, signInWithKey } from "./lib/devices.mjs";

const OUT = join(import.meta.dirname, "../.harness/layout-devices");
const USER_DATA = join(import.meta.dirname, "../../desktop/.harness/userdata-layout-devices");
const stamp = Date.now().toString(36);
const me = `layouts.${stamp}@example.com`;
mkdirSync(OUT, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });

const site = createServer((_q, r) => r.writeHead(200, { "content-type": "text/html" }).end("<title>Shared layout site</title><meta name=viewport content='width=device-width'><body style='font:20px system-ui;padding:20px'><h1>Shared layout site</h1><p>Set on the Mac.</p>"));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;
const HOST = `localhost:${site.address().port}`;
const f = failures("layout-devices");

// 1. The Mac: sign up, then split the conversation with Noa.
const signup = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `lay_${stamp.slice(-5)}`)));
const macLines = await mac(
  "layout",
  [
    ...signup,
    "room:Noa",
    "wait:Hi, I'm Noa",
    "sleep:1000",
    "click:Edit layout",
    "wait:Editing the layout",
    "click:Split Conversation right",
    `type:Website address=${SITE}`,
    "dialog-click:Show website",
    "gone-el:[aria-label='What this area shows']",
    "click:Split Conversation down",
    "type:Topic name=Budget",
    "dialog-click:Create topic",
    "gone-el:[aria-label='What this area shows']",
    "confirm:yes",
    "click:Done",
    "wait:Layout saved",
    "wait-layout:Noa=chat,chat,website",
    "area-wait:1|Shared layout site",
    "sleep:2000",
    "shot:mac-1-layout",
    // Time for the Mac to put the new keys in the key backup (where the phones get them).
    "sleep:20000",
    "room-layout:Noa",
    "state",
  ],
  { out: OUT, userData: USER_DATA, onFail: f.fail },
);
const key = recoveryKeyFrom(macLines);
if (!key) f.fail("no recovery key from the Mac");

// 2. Each phone, a new device on the same account: the same areas, as tabs.
const onPhone = (kind) => [
  ...signInWithKey(me, key),
  "sleep:3000",
  "room:Noa",
  "wait-layout:Noa=chat,chat,website",
  "wait-el:[role='tablist']",
  // The names are encrypted: they show once this device has the keys from the backup.
  "wait:Budget",
  `wait:${HOST}`,
  "sleep:1500",
  `shot:${kind}-1-tabs`,
  // The topic, by its name (the encrypted notice, readable on this verified device).
  "click:Budget",
  "wait:No replies yet",
  "sleep:800",
  `shot:${kind}-2-topic`,
  `click:${HOST}`,
  "wait:Everyone here follows you",
  "sleep:3500",
  `shot:${kind}-3-website`,
  "room-layout:Noa",
  "state",
];
if (!f.failed) await phone("iphone", "layout", onPhone("iphone"), { out: OUT, keep: false, onFail: f.fail });
if (!f.failed) await phone("android", "layout", onPhone("android"), { out: OUT, keep: false, onFail: f.fail });

site.close();
console.log(`[layout-devices] screenshots in ${OUT}`);
console.log(f.failed ? "[layout-devices] FAILED" : "[layout-devices] PASS: one layout on the Mac, the iPhone and Android");
process.exit(f.failed ? 1 : 0);
