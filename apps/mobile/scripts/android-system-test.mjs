#!/usr/bin/env node
// What only Android has, on the real app (emulator or phone): the system back
// gesture (closes what's on top, then a thread, a website's history, the
// conversation; at the list W4 goes to the background and comes back as it
// was), notifications (Noa answers while you're elsewhere, tapping it opens the
// conversation, opening clears it) and w4:// links from other apps.
//   node apps/mobile/scripts/android-system-test.mjs
// Needs the stack, API, the crew, EMAIL_SIGNIN=direct and an emulator (booted if none is running).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/android-system");
mkdirSync(OUT, { recursive: true });

// Two pages, so a website has history to go back through.
const page = (title, body) => `<title>${title}</title><meta name=viewport content='width=device-width'><body style='font:20px system-ui;padding:24px'><h1>${title}</h1>${body}`;
const site = createServer((req, res) => res.writeHead(200, { "content-type": "text/html" }).end(req.url?.startsWith("/two") ? page("Page two", "<p>The second page.</p>") : page("W4 Test Site", "<p><a href='/two'>Page two</a></p>")));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;

const s = Date.now().toString(36).slice(-5);
const steps = [
  ...signUp({ name: "Ava Stone", handle: `avad_${s}`, email: `ava.droid.${s}@example.com` }),
  "host:allow-notifications",
  // Back closes what's on top first: the long-press sheet, then a thread, then the conversation.
  "room:Noa",
  "wait-view:room",
  "sleep:1000",
  "remember:room",
  "msg-press:I'm Noa",
  "wait-el:[role='menu']",
  "shot:s1-sheet",
  "host:back",
  "gone-el:[role='menu']",
  "wait-view:room",
  "msg-press:I'm Noa",
  "click:Start a thread",
  "wait:No replies yet",
  "shot:s2-thread",
  "host:back",
  "gone-el:[aria-label='Back to the conversation']",
  "wait-view:room",
  "host:back",
  "wait-view:home",
  "shot:s3-list",
  // A website: Back goes back through its pages first, then to the list.
  `open-url:${SITE}`,
  "wait:W4 Test Site",
  "sleep:1500",
  `js:(window.w4.oldWeb.navigate("${SITE}two", "personal"), "navigating")`,
  `wait-value:Address=${SITE}two`,
  "wait:Page two",
  "sleep:1000",
  "shot:s4-page-two",
  "host:back",
  `wait-value:Address=${SITE}`,
  "wait-view:oldweb",
  "sleep:800",
  "shot:s5-back-to-page-one",
  "host:back",
  "wait-view:home",
  // At the list, Back puts W4 away (still running and signed in); it comes back where it was.
  "host:back",
  "sleep:1500",
  "host:foreground=background",
  "host:front",
  "sleep:1500",
  "host:foreground=w4",
  "wait-view:home",
  "phase:ready",
  // Noa answers while you're in the list: a notification; tapping it opens the conversation, which clears it.
  "room:Noa",
  "type:Message Noa…=Reply with just the word pong, nothing else.",
  "key:Enter",
  "sent",
  "go:home",
  "host:wait-notification=pong",
  "host:shade",
  "sleep:1200",
  "shot:s6-notification",
  "host:shade-close",
  "host:notify-tap={room}",
  "wait-view:room",
  "sleep:2000",
  "host:no-notification=pong",
  "shot:s7-opened-from-notification",
  // A w4:// link from another app opens its conversation.
  "go:home",
  "wait-view:home",
  "host:link=w4://room/{room}",
  "wait-view:room",
  "state",
];
const file = join(OUT, "steps.json");
writeFileSync(file, JSON.stringify(steps));
const child = spawn("node", [join(ROOT, "scripts/android-harness.mjs"), file], { env: { ...process.env, W4_ANDROID_OUT: OUT }, stdio: "inherit" });
child.on("exit", (code) => {
  site.close();
  process.exit(code ?? 1);
});
