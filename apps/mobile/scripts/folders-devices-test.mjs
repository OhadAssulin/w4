#!/usr/bin/env node
// Sidebar folders on the Mac, the iPhone and Android (the real apps), one account:
//  1. the Mac makes "Trips" (Paris, Lisbon) and "Family" (Family dinner) from the
//     conversations' ⋯ menus, and closes Family (closing is per device)
//  2. the iPhone, a new device, shows the same folders (open); press and hold
//     "Rome trip" → Add to folder → Trips; press and hold Family → rename it; pins Trips;
//     drags with a finger (hold, then move): Paris to the top of Trips (Trips keeps that
//     order), Lisbon onto Family & friends
//  3. Android, another new device, shows what the iPhone did (Trips in its order);
//     "Paris trip" → Move to another folder → a new "Europe"; unpins Trips; drags
//     Family & friends into Pinned and Noa (pinned) onto Europe; deletes Trips keeping
//     its conversation, then Europe with its conversations
//  4. the Mac again (the same device as in 1) shows Android's folders, Family still
//     closed, and Europe's conversations gone
//   pnpm --filter @w4/desktop build && node apps/mobile/scripts/folders-devices-test.mjs
// Needs the stack, API, the crew, EMAIL_SIGNIN=direct, a booted Simulator and an
// Android emulator (android-harness.mjs boots one if none is running).
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "../../desktop/scripts/harness-steps.mjs";
import { failures, mac, phone, recoveryKeyFrom, signInWithKey } from "./lib/devices.mjs";

const OUT = join(import.meta.dirname, "../.harness/folders-devices");
const USER_DATA = join(import.meta.dirname, "../../desktop/.harness/userdata-folders-devices");
const stamp = Date.now().toString(36);
const me = `folders.dev.${stamp}@example.com`;
const MENU = "[role='menu']";
mkdirSync(OUT, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const f = failures("folders-devices");

// 1. The Mac.
const signup = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `fdev_${stamp.slice(-5)}`)));
const addToNew = (room, folder) => [`click:Options for ${room}`, `click-in:${MENU}|Add to folder`, `click-in:${MENU}|New folder…`, `type:Folder name=${folder}`, "dialog-click:Create folder", `wait:Added to ${folder}`];
const macLines = await mac(
  "folders-1",
  [
    ...signup,
    "new-room:Paris trip",
    "sleep:300",
    "new-room:Lisbon trip",
    "sleep:300",
    "new-room:Family dinner",
    "sleep:300",
    "new-room:Rome trip",
    "sleep:1200",
    // The first folder: no folders yet, so straight to a new one.
    "click:Options for Paris trip",
    `click-in:${MENU}|Add to folder`,
    "type:Folder name=Trips",
    "dialog-click:Create folder",
    "wait:Added to Trips",
    "click:Options for Lisbon trip",
    `click-in:${MENU}|Add to folder`,
    `click-in:${MENU}|Trips`,
    ...addToNew("Family dinner", "Family"),
    "wait-folders:Trips=Lisbon trip+Paris trip | Family=Family dinner",
    "click:Family folder, open",
    "wait-folders:Trips=Lisbon trip+Paris trip | Family(closed)=",
    "sleep:1500",
    "shot:mac-1-folders",
    "folder-data",
    "state",
  ],
  { out: OUT, userData: USER_DATA, onFail: f.fail },
);
const key = recoveryKeyFrom(macLines);
if (!key) f.fail("no recovery key from the Mac");

// 2. The iPhone: a new device on the same account.
const iphone = [
  ...signInWithKey(me, key),
  "sleep:2000",
  // Folders sync; closing one doesn't (Family is open here).
  "wait-folders:Trips=Lisbon trip+Paris trip | Family=Family dinner",
  "sleep:1000",
  "shot:iphone-1-same-folders",
  // Press and hold a conversation: its menu (iOS has no right-click, and no hover for ⋯).
  "hold:Rome trip",
  "sleep:400",
  "shot:iphone-2-hold-menu",
  `click-in:${MENU}|Add to folder`,
  `wait-el:${MENU}`,
  "sleep:400",
  "shot:iphone-3-folder-picker",
  `click-in:${MENU}|Trips`,
  "wait-folders:Trips=Rome trip+Lisbon trip+Paris trip | Family=Family dinner",
  // Press and hold the folder: rename it.
  "hold:Family folder, open",
  "sleep:400",
  "shot:iphone-4-folder-menu",
  `click-in:${MENU}|Rename folder…`,
  "wait:Rename folder",
  "type:Folder name=Family & friends",
  "dialog-click:Save",
  "wait-folders:Trips=Rome trip+Lisbon trip+Paris trip | Family & friends=Family dinner",
  // Pin Trips: into Pinned, at the top.
  "hold:Trips folder, open",
  `click-in:${MENU}|Pin to top`,
  "wait-folders:Trips(pinned)=Rome trip+Lisbon trip+Paris trip | Family & friends=Family dinner",
  // Drag with a finger: hold, then move. Paris to the top of Trips: Trips keeps that order.
  "drag-hold:Paris trip=>Rome trip:before",
  "sleep:400",
  "shot:iphone-5-dragging",
  "drag-release",
  "wait-folders:Trips(pinned)=Paris trip+Rome trip+Lisbon trip | Family & friends=Family dinner",
  // Lisbon onto Family & friends' name: into it.
  "drag:Lisbon trip=>folder:Family & friends",
  "wait-folders:Trips(pinned)=Paris trip+Rome trip | Family & friends=Family dinner+Lisbon trip",
  "wait-pinned:Noa+[Trips]",
  "sleep:1500",
  "shot:iphone-6-after",
  "folder-data",
  "state",
];
if (!f.failed) await phone("iphone", "folders", iphone, { out: OUT, keep: false, onFail: f.fail });

// 3. Android: another new device.
const android = [
  ...signInWithKey(me, key),
  "sleep:2000",
  // Trips in the order the iPhone gave it.
  "wait-folders:Trips(pinned)=Paris trip+Rome trip | Family & friends=Family dinner+Lisbon trip",
  "sleep:1000",
  "shot:android-1-iphones-folders",
  "hold:Paris trip",
  "sleep:400",
  "shot:android-2-hold-menu",
  `click-in:${MENU}|Move to another folder`,
  `click-in:${MENU}|New folder…`,
  "wait:New folder",
  "type:Folder name=Europe",
  "dialog-click:Create folder",
  "wait-folders:Trips(pinned)=Rome trip | Family & friends=Family dinner+Lisbon trip | Europe=Paris trip",
  "hold:Trips folder, open",
  `click-in:${MENU}|Unpin`,
  "wait-folders:Trips=Rome trip | Family & friends=Family dinner+Lisbon trip | Europe=Paris trip",
  // Drag a folder into Pinned, and a pinned conversation onto a folder.
  "drag-hold:folder:Family & friends=>zone:pinned",
  "sleep:400",
  "shot:android-3-dragging-a-folder",
  "drag-release",
  "wait-folders:Family & friends(pinned)=Family dinner+Lisbon trip | Trips=Rome trip | Europe=Paris trip",
  "drag:Noa=>folder:Europe",
  "wait-folders:Family & friends(pinned)=Family dinner+Lisbon trip | Trips=Rome trip | Europe=Paris trip+Noa",
  "wait-pinned:[Family & friends]",
  // Delete Trips, keeping its conversation (back to Recent).
  "hold:Trips folder, open",
  `click-in:${MENU}|Delete folder…`,
  "wait:What should happen to its 1 conversation?",
  "dialog-click:Delete folder",
  "wait-folders:Family & friends(pinned)=Family dinner+Lisbon trip | Europe=Paris trip+Noa",
  // Delete Europe and its conversations.
  "hold:Europe folder, open",
  `click-in:${MENU}|Delete folder…`,
  "dialog-click:Delete them too",
  "sleep:400",
  "shot:android-4-delete-them-too",
  "dialog-click:Delete folder and 2 conversations",
  "wait-no-room:Paris trip",
  "wait-no-room:Noa",
  "wait-folders:Family & friends(pinned)=Family dinner+Lisbon trip",
  "sleep:1500",
  "shot:android-5-after",
  "folder-data",
  "state",
];
if (!f.failed) await phone("android", "folders", android, { out: OUT, keep: false, onFail: f.fail });

// 4. The Mac again: Android's folders; Family & friends still closed on this device.
if (!f.failed)
  await mac(
    "folders-2",
    ["ready", "phase:ready", "wait-folders:Family & friends(pinned,closed)=", "wait-no-room:Paris trip", "wait-no-room:Noa", "sleep:1500", "shot:mac-2-after-phones", "folder-data", "state"],
    { out: OUT, userData: USER_DATA, onFail: f.fail },
  );

console.log(`[folders-devices] screenshots in ${OUT}`);
console.log(f.failed ? `[folders-devices] FAILED\n${f.list.join("\n")}` : "[folders-devices] PASS: the same folders on the Mac, the iPhone and Android");
process.exit(f.failed ? 1 : 0);
