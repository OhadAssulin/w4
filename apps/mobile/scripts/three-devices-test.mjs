#!/usr/bin/env node
// One person, three devices: the Mac (the real desktop app), an iPhone (the real
// iPhone app in the Simulator) and an Android phone (the real Android app on the
// emulator). What you set up follows you to each, and handoff goes all the way round:
//  1. Mac: sign up; Haring's view in the side panel and saved; a pinned website.
//  2. iPhone (new device): sign in with the recovery key; the site, the view's place and the saved app are there.
//  3. Android (new device): sign in with the recovery key; the same is there. Pin
//     another website; type a draft in Haring's conversation.
//  4. Mac: "Continue from your Android phone" → Open → Android's draft. The site
//     pinned on Android is in the sidebar. Type a new draft.
//  5. iPhone (same install): "Continue from your Mac" → Open → the Mac's draft; the
//     Android site is there too. Type a new draft.
//  6. Android (same install): "Continue from your iPhone" → Open → the iPhone's draft.
//   pnpm --filter @w4/desktop build && node apps/mobile/scripts/three-devices-test.mjs
// Needs the stack, API, the crew (with Final Art), EMAIL_SIGNIN=direct, a booted
// Simulator and an Android emulator (android-harness.mjs boots one if none is running).
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { macSetUp, phoneSeesWhatFollowed, pickUp, pinSite, typeDraft } from "./lib/continuity-steps.mjs";
import { failures, mac, phone, recoveryKeyFrom, signInWithKey } from "./lib/devices.mjs";

const OUT = join(import.meta.dirname, "../.harness/three-devices");
const USER_DATA = join(import.meta.dirname, "../../desktop/.harness/userdata-three-devices");
const stamp = Date.now().toString(36);
const me = `three.${stamp}@example.com`;
const MAC_SITE = "W4 site pinned on the Mac";
const ANDROID_SITE = "W4 site pinned on Android";
const DRAFTS = { android: "what about the budget?", mac: "and show me the dashboard", iphone: "one more thing from the iPhone" };
mkdirSync(OUT, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });

const page = (title) => `<title>${title}</title><meta name=viewport content='width=device-width'><body style='font:18px system-ui;padding:24px'><h1>${title}</h1>`;
const site = createServer((q, r) => r.writeHead(200, { "content-type": "text/html" }).end(page(q.url?.startsWith("/android") ? ANDROID_SITE : MAC_SITE)));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;
const f = failures("three");
const onMac = { out: OUT, userData: USER_DATA, onFail: f.fail };
const on = (keep) => ({ out: OUT, keep, onFail: f.fail });
const step = async (run) => {
  if (!f.failed) await run();
};

// 1. The Mac.
const key = recoveryKeyFrom(await mac("1", macSetUp(me, `three_${stamp.slice(-5)}`, SITE, MAC_SITE), onMac));
if (!key) f.fail("no recovery key from the Mac");

// 2. The iPhone, a new device: what you set up on the Mac is there.
await step(() => phone("iphone", "1", [...signInWithKey(me, key), ...phoneSeesWhatFollowed("iphone", MAC_SITE), "go:home", "sleep:2000", "state"], on(false)));

// 3. Android, a new device: the same; then a site pinned and a draft typed here.
await step(() =>
  phone("android", "1", [...signInWithKey(me, key), ...phoneSeesWhatFollowed("android", MAC_SITE), "go:home", "sleep:1000", ...pinSite(`${SITE}android`, ANDROID_SITE), "shot:android-4-pinned", "room:Haring", "sleep:2000", "layout:chat", ...typeDraft(DRAFTS.android), "state"], on(false)),
);

// 4. The Mac picks up Android's conversation and sees Android's site; a draft here.
await step(() => mac("2", ["ready", "phase:ready", `wait:${ANDROID_SITE}`, ...pickUp("mac-2-from-android", "your Android phone", DRAFTS.android), ...typeDraft(DRAFTS.mac, false), "state"], onMac));

// 5. The iPhone picks up the Mac's; Android's site is there too; a draft here.
await step(() => phone("iphone", "2", ["ready", "phase:ready", `wait:${ANDROID_SITE}`, ...pickUp("iphone-5-from-mac", "your Mac", DRAFTS.mac), ...typeDraft(DRAFTS.iphone), "state"], on(true)));

// 6. Android picks up the iPhone's.
await step(() => phone("android", "2", ["ready", "phase:ready", ...pickUp("android-6-from-iphone", "your iPhone", DRAFTS.iphone), "state"], on(true)));

site.close();
console.log(`[three] screenshots in ${OUT}`);
console.log(f.failed ? "[three] FAILED" : "[three] PASS: Mac → iPhone → Android → Mac → iPhone → Android");
process.exit(f.failed ? 1 : 0);
