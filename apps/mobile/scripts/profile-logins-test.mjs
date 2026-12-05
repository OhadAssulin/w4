#!/usr/bin/env node
// Website logins per profile on a phone (like the desktop's per-profile sessions;
// iOS 17 website data stores, Android WebView profiles):
// signed in to a site in Personal, a new profile opens it signed out, and
// Personal is still signed in.
//   node apps/mobile/scripts/profile-logins-test.mjs [iphone|android]
// Needs the stack, API, EMAIL_SIGNIN=direct and a booted Simulator (iOS 17+) / emulator.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ROOT = join(import.meta.dirname, "..");
const ANDROID = process.argv[2] === "android";
const OUT = join(ROOT, ANDROID ? ".harness/profile-logins-android" : ".harness/profile-logins");
mkdirSync(OUT, { recursive: true });

// A site with a login cookie: /login?as=<name> signs you in, / says who you are.
const site = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/login") {
    res.writeHead(302, { "set-cookie": `who=${encodeURIComponent(url.searchParams.get("as") ?? "")}; Path=/; Max-Age=86400`, location: "/" });
    return res.end();
  }
  const who = /(?:^|;\s*)who=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
  const text = who ? `Signed in as ${decodeURIComponent(who)}` : "Not signed in";
  res.writeHead(200, { "content-type": "text/html" }).end(`<title>${text}</title><meta name=viewport content='width=device-width'><body style='font:20px system-ui;padding:24px'><h1>${text}</h1>`);
});
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${site.address().port}/`;

const s = Date.now().toString(36).slice(-5);
const steps = [
  ...signUp({ name: "Ava Stone", handle: `avaw_${s}`, email: `ava.logins.${s}@example.com` }),
  `open-url:${SITE}login?as=Ava`,
  "wait:Signed in as Ava",
  "sleep:1200",
  "shot:l1-personal-signed-in",
  "go:home",
  "click:New profile",
  "wait:Like a space in Arc",
  "type:Side project=Work",
  "click:Create profile",
  "wait:Work is ready",
  "sleep:800",
  `open-url:${SITE}`,
  "wait:Not signed in",
  "sleep:1200",
  "shot:l2-work-signed-out",
  "go:home",
  "click:Personal profile",
  "sleep:800",
  `open-url:${SITE}`,
  "wait:Signed in as Ava",
  "sleep:1000",
  "shot:l3-personal-still-signed-in",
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
