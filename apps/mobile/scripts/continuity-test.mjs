#!/usr/bin/env node
// One person, two devices: the Mac (the real desktop app) and an iPhone (the
// real iPhone app in the Simulator), moving back and forth.
//  1. Mac: sign up; in Haring's conversation move a view to the side panel and
//     save it to the library; pin a website. End up in Noa's conversation.
//  2. iPhone (new device): sign in to the same account with the recovery key.
//     The pinned site, the view's place (side panel) and the saved app are there.
//     Type a draft in Haring's conversation, then go back to the list.
//  3. Mac again: "Continue from your iPhone" → Open → the iPhone's draft is in
//     the composer. Type a new one.
//  4. iPhone again (same install): "Continue from your Mac" → Open → the Mac's draft.
//   pnpm --filter @w4/desktop build && node apps/mobile/scripts/continuity-test.mjs
// Needs the stack, API, the crew (with Final Art), EMAIL_SIGNIN=direct and a booted Simulator.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "../../desktop/scripts/harness-steps.mjs";
import { electronEnv } from "../../desktop/scripts/electron-env.mjs";

const DESKTOP = join(import.meta.dirname, "../../desktop");
const MOBILE = join(import.meta.dirname, "..");
const OUT = join(MOBILE, ".harness/continuity");
const USER_DATA = join(DESKTOP, ".harness/userdata-continuity");
const stamp = Date.now().toString(36);
const me = `continuity.${stamp}@example.com`;
const INLINE = "[aria-label='Open in the side panel']";
const BANNER = "[aria-label='Continue from your other device']";
mkdirSync(OUT, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });

const site = createServer((_q, r) => r.writeHead(200, { "content-type": "text/html" }).end("<title>W4 continuity site</title><meta name=viewport content='width=device-width'><body style='font:18px system-ui;padding:24px'><h1>W4 continuity site</h1><p>Pinned on the Mac.</p>"));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;

let failed = false;
const fail = (why) => {
  failed = true;
  console.log(`[continuity] FAIL: ${why}`);
};

/** Runs the desktop app (same user data every time: one device) through `steps`. */
function desktop(name, steps) {
  const script = join(DESKTOP, ".harness", `continuity-${name}.json`);
  writeFileSync(script, JSON.stringify(steps));
  const out = [];
  return new Promise((resolve) => {
    const child = spawn(join(DESKTOP, "node_modules/.bin/electron"), ["."], {
      cwd: DESKTOP,
      env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!line.includes("[harness]")) continue;
        console.log(`[mac] ${line.replace(/^.*\[harness\] /, "").slice(0, 240)}`);
        out.push(line);
        const result = line.split(" → ")[1] ?? "";
        if (/^(not found|timeout|no input|still there|failed)/i.test(result)) fail(`mac ${name}: ${line.slice(0, 200)}`);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", () => resolve(out));
  });
}

/** Runs the iPhone app through `steps`; `keep`: the same install (the same device). */
function iphone(name, steps, keep) {
  const file = join(OUT, `iphone-${name}.json`);
  writeFileSync(file, JSON.stringify(steps));
  return new Promise((resolve) => {
    const child = spawn("node", [join(MOBILE, "scripts/ios-harness.mjs"), file], {
      env: { ...process.env, W4_IOS_OUT: OUT, ...(keep ? { W4_IOS_KEEP: "1" } : {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const onData = (d) => {
      for (const line of d.toString().split("\n")) {
        if (!line.trim()) continue;
        console.log(line.replace("[ios]", "[iphone]").slice(0, 260));
        if (line.startsWith("FAILED")) fail(`iphone ${name}`);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      if (code !== 0) fail(`iphone ${name} exited ${code}`);
      resolve();
    });
  });
}

// 1. The Mac.
const signup = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `cont_${stamp.slice(-5)}`)));
const mac1 = await desktop("1", [
  ...signup,
  "go:agent=haring",
  "wait:Your guide to Final Art",
  "dialog-click:Start a conversation",
  "wait:I'm Haring",
  "sleep:1500",
  "permissions",
  "click:Follows along",
  "sleep:800",
  "escape",
  "type:Message everyone…=Show me the latest 5 tweets.",
  "key:Enter",
  "sent",
  `wait-count:${INLINE}=1`,
  "gone-el:[data-typing]",
  "sleep:2500",
  // Haring put it inline; this person wants it in the side panel, and saved.
  "click:Open in the side panel",
  `wait-count:${INLINE}=0`,
  "sleep:1000",
  "click:Save to library",
  "sleep:1000",
  "shot:mac-1-haring",
  `open-url:${SITE}`,
  "wait:W4 continuity site",
  "sleep:1500",
  "click:Pin this site (stays in the sidebar, keeps you signed in)",
  "sleep:1500",
  "shot:mac-1-site-pinned",
  "room:Noa",
  "sleep:3000",
  "state",
]);
const key = mac1.map((l) => l.match(/read-recovery-key → KEY:([A-Za-z0-9 ]+)/)?.[1]).find(Boolean)?.trim();
if (!key) fail("no recovery key from the Mac");

// 2. The iPhone: a new device on the same account.
if (!failed) {
  await iphone("1", [
    "ready",
    "click:Continue with email",
    `type:Email address=${me}`,
    "click:Continue",
    "phase:verify-device",
    "click:Use your recovery key",
    `type:Recovery key=${key}`,
    "click:Unlock my messages",
    "phase:ready",
    "sleep:4000",
    // The site pinned on the Mac is in the list.
    "wait:W4 continuity site",
    "shot:iphone-1-list",
    "room:Haring",
    "sleep:2500",
    // The view lives in the side panel here too (a card, not inline), and it's saved.
    "layout:chat",
    "wait:Open app",
    `wait-count:${INLINE}=0`,
    "shot:iphone-2-haring",
    "click:Open app",
    "wait-el:[aria-label='Remove from library']",
    "sleep:2500",
    "shot:iphone-3-view-saved",
    "layout:chat",
    "sleep:600",
    "type:Message everyone…=what about the budget?",
    "sleep:3500",
    "go:home",
    "sleep:2500",
    "state",
  ]);
}

// 3. Back on the Mac: pick up the iPhone's conversation, with its draft.
if (!failed) {
  await desktop("2", [
    "ready",
    "phase:ready",
    `wait-el:${BANNER}`,
    "wait:Continue from your iPhone",
    "sleep:800",
    "shot:mac-2-continue-from-iphone",
    `click-in:${BANNER}|Open`,
    "wait-value:Message everyone…=what about the budget?",
    "sleep:1200",
    "shot:mac-3-draft-from-iphone",
    // A new draft here (still in Haring's conversation), then off to the iPhone.
    "type:Message everyone…=and show me the dashboard",
    "sleep:3500",
    "state",
  ]);
}

// 4. The iPhone again (same device): pick up the Mac's.
if (!failed) {
  await iphone(
    "2",
    [
      "ready",
      "phase:ready",
      `wait-el:${BANNER}`,
      "wait:Continue from your Mac",
      "wait:and show me the dashboard",
      "sleep:800",
      "shot:iphone-4-continue-from-mac",
      `click-in:${BANNER}|Open`,
      "wait-value:Message everyone…=and show me the dashboard",
      "sleep:1200",
      "shot:iphone-5-draft-from-mac",
      "state",
    ],
    true,
  );
}

site.close();
console.log(`[continuity] screenshots in ${OUT}`);
console.log(failed ? "[continuity] FAILED" : "[continuity] PASS");
process.exit(failed ? 1 : 0);
