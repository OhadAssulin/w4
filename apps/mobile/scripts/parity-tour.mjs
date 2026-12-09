#!/usr/bin/env node
// The desktop's newer features, on a phone (the real iPhone app in the Simulator,
// or the real Android app on the emulator):
// the Agent Store and your picture/name for an agent, an agent's emoji reaction,
// inline apps, side-panel tabs (over the chat on a phone) and moving apps back,
// "Convert to inline UI" from the long-press sheet, threads, profiles, a pinned
// website in full screen, and "W4 as <agent>".
//   node apps/mobile/scripts/parity-tour.mjs [iphone|android]
// Needs the stack, API, the crew (with Final Art), EMAIL_SIGNIN=direct and a booted Simulator / emulator.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ROOT = join(import.meta.dirname, "..");
const ANDROID = process.argv[2] === "android";
const OUT = join(ROOT, ANDROID ? ".harness/parity-android" : ".harness/parity");
mkdirSync(OUT, { recursive: true });
const s = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `avap_${s}`, email: `ava.parity.${s}@example.com` };
const INLINE = "[aria-label='Open in the side panel']";
const TAB = "[role='tablist'] [role='tab']";
const ask = (text) => [`type:Message everyone…=${text}`, "key:Enter", "sent", "sleep:3000", "gone-el:[data-typing]", "sleep:2500"];

const steps = [
  ...signUp(me),
  // The Agent Store: Haring, with the picture and name you choose for him.
  "go:agent=haring",
  "wait:Your guide to Final Art",
  "click:Show Another look",
  "wait:now shows with another look",
  "click:Give it your own name",
  "wait:Name and picture for Haring",
  "type:Haring=Keith",
  "dialog-click:Save",
  "wait:You'll see Keith",
  "sleep:800",
  "shot:p01-store-keith",
  "dialog-click:Start a conversation",
  "wait:I'm Haring",
  "sleep:1500",
  "permissions",
  "click:Follows along",
  "sleep:800",
  "escape",
  "shot:p02-conversation-wears-your-choice",
  // He reacts first, then posts Final Art's view inline.
  "type:Message everyone…=Show me the latest 5 tweets.",
  "key:Enter",
  "sent",
  "wait-el:[aria-label$='See who reacted']",
  `wait-count:${INLINE}=1`,
  "gone-el:[data-typing]",
  "sleep:3000",
  "shot:p03-inline-view",
  // A text answer, turned into a UI from the long-press sheet.
  ...ask("In text please, no app: name the 2 newest Hugging Face papers, one line each."),
  "shot:p04-text-answer",
  "msg-press:",
  "click:Convert to inline UI",
  "wait:is turning this into a UI",
  `wait-count:${INLINE}=2`,
  "gone-el:[data-typing]",
  "sleep:4000",
  "shot:p05-converted",
  // Both to the side panel: on a phone it's over the chat, with tabs.
  "click:Open in the side panel",
  "sleep:1200",
  "layout:chat",
  "sleep:600",
  "click:Open in the side panel",
  `wait-count:${TAB}=2`,
  "sleep:2500",
  "shot:p06-tabs",
  "click:Show in the conversation",
  `wait-count:${INLINE}=1`,
  "sleep:1500",
  "shot:p07-back-inline",
  // A thread, full screen with Back.
  "layout:chat",
  "msg-press:I'm Haring",
  "click:Start a thread",
  "wait:No replies yet",
  "type:Reply in thread…=Thanks, Keith!",
  "key:Enter",
  "sent",
  "sleep:1500",
  "shot:p08-thread",
  "click:Back to the conversation",
  "sleep:800",
  // "W4 as Haring": his conversations, one screen at a time (the row shows your name for him).
  "go:mine=haring",
  "click:Open W4 as Haring",
  "wait:W4 as Haring",
  "sleep:1200",
  "shot:p09-as-agent-list",
  "click-in:[aria-label=\"Haring's conversations\"]|Keith",
  "sleep:2500",
  "shot:p10-as-agent-conversation",
  "click:Back",
  "click:My W4",
  "sleep:1000",
  // Profiles.
  "go:home",
  "click:New profile",
  "wait:Like a space in Arc",
  "type:Side project=Side project",
  "click:Create profile",
  "wait:Side project is ready",
  "sleep:1200",
  "shot:p11-new-profile",
  "click:Personal profile",
  "sleep:800",
  // A website: pinned, then full screen.
  "open-url:{SITE}",
  "wait:W4 Test Site",
  "sleep:2000",
  "click:Pin this site (stays in the sidebar, keeps you signed in)",
  "sleep:1000",
  "click:Full screen (Esc to leave)",
  "wait:Exit full screen",
  "sleep:1500",
  "shot:p12-site-full-screen",
  "click:Exit full screen",
  "sleep:1000",
  "go:home",
  "sleep:800",
  "shot:p13-list",
  "state",
];

const file = join(OUT, "steps.json");
writeFileSync(file, JSON.stringify(steps));
const harness = ANDROID ? ["android-harness.mjs", "W4_ANDROID_OUT"] : ["ios-harness.mjs", "W4_IOS_OUT"];
const child = spawn("node", [join(ROOT, "scripts", harness[0]), file], { env: { ...process.env, [harness[1]]: OUT }, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
