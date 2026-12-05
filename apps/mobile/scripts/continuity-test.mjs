#!/usr/bin/env node
// One person, two devices: the Mac (the real desktop app) and a phone (the real
// iPhone app in the Simulator, or the Android app on the emulator), moving back and forth.
//  1. Mac: sign up; in Haring's conversation move a view to the side panel and
//     save it to the library; pin a website. End up in Noa's conversation.
//  2. Phone (new device): sign in to the same account with the recovery key.
//     The pinned site, the view's place (side panel) and the saved app are there.
//     Type a draft in Haring's conversation, then go back to the list.
//  3. Mac again: "Continue from your iPhone / Android phone" → Open → the phone's
//     draft is in the composer. Type a new one.
//  4. Phone again (same install): "Continue from your Mac" → Open → the Mac's draft.
//   pnpm --filter @w4/desktop build && node apps/mobile/scripts/continuity-test.mjs [iphone|android]
// Needs the stack, API, the crew (with Final Art), EMAIL_SIGNIN=direct and a booted Simulator / emulator.
// All three devices together: three-devices-test.mjs.
import { createServer } from "node:http";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { macSetUp, phoneSeesWhatFollowed, pickUp, typeDraft } from "./lib/continuity-steps.mjs";
import { failures, mac, phone, recoveryKeyFrom, signInWithKey } from "./lib/devices.mjs";

const KIND = process.argv[2] === "android" ? "android" : "iphone";
const LABEL = KIND === "android" ? "your Android phone" : "your iPhone";
const OUT = join(import.meta.dirname, "..", `.harness/continuity${KIND === "android" ? "-android" : ""}`);
const USER_DATA = join(import.meta.dirname, "../../desktop/.harness/userdata-continuity");
const stamp = Date.now().toString(36);
const me = `continuity.${stamp}@example.com`;
const TITLE = "W4 continuity site";
mkdirSync(OUT, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });

const site = createServer((_q, r) => r.writeHead(200, { "content-type": "text/html" }).end(`<title>${TITLE}</title><meta name=viewport content='width=device-width'><body style='font:18px system-ui;padding:24px'><h1>${TITLE}</h1><p>Pinned on the Mac.</p>`));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;
const f = failures("continuity");
const onMac = { out: OUT, userData: USER_DATA, onFail: f.fail };
const onPhone = (keep) => ({ out: OUT, keep, onFail: f.fail });

// 1. The Mac.
const key = recoveryKeyFrom(await mac("1", macSetUp(me, `cont_${stamp.slice(-5)}`, SITE, TITLE), onMac));
if (!key) f.fail("no recovery key from the Mac");

// 2. The phone: a new device on the same account.
if (!f.failed) await phone(KIND, "1", [...signInWithKey(me, key), ...phoneSeesWhatFollowed(KIND, TITLE), ...typeDraft("what about the budget?"), "state"], onPhone(false));

// 3. Back on the Mac: pick up the phone's conversation, with its draft; a new draft here.
if (!f.failed) await mac("2", ["ready", "phase:ready", ...pickUp(`mac-2-from-${KIND}`, LABEL, "what about the budget?"), ...typeDraft("and show me the dashboard", false), "state"], onMac);

// 4. The phone again (same device): pick up the Mac's.
if (!f.failed) await phone(KIND, "2", ["ready", "phase:ready", ...pickUp(`${KIND}-4-from-mac`, "your Mac", "and show me the dashboard"), "state"], onPhone(true));

site.close();
console.log(`[continuity] screenshots in ${OUT}`);
console.log(f.failed ? "[continuity] FAILED" : "[continuity] PASS");
process.exit(f.failed ? 1 : 0);
