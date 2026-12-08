#!/usr/bin/env node
// W4 Passwords on a phone (the real iPhone app in the Simulator, or the real
// Android app on the emulator), in a website tab's native page:
//  1. signing in on a site: "Save password for localhost?"; saved, it's in Settings → Passwords
//  2. the sign-in page again: the fill bar offers it; tapping it fills the page's form
//     (the site checks it got the saved username and password)
//  3. a sign-up form's new-password field: "Use a strong password"
// The harness can't type into a native page, so the test site acts as the person:
// ?as=<email> fills and sends its own form, ?check=1 sends it once W4 has filled it.
//   node apps/mobile/scripts/passwords-phone-test.mjs [iphone|android]
// Needs the stack, the API, EMAIL_SIGNIN=direct and a booted Simulator / emulator
// (W4_IOS_SIM picks the simulator).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ANDROID = process.argv[2] === "android";
const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ANDROID ? ".harness/passwords-android" : ".harness/passwords-iphone");
mkdirSync(OUT, { recursive: true });
const PORT = 5277;
const BANK = `http://localhost:${PORT}`;
const EMAIL = "ava@bank.test";
const PASSWORD = "Tr0ub4dor&3";

// The test bank: a sign-in page, a sign-up page, and what each sign-in sent.
const posts = [];
const page = (title, body) =>
  `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>${title}</title>` +
  `<body style="font:17px system-ui;padding:24px;max-width:420px;margin:auto"><h1 style="font-size:24px">${title}</h1>${body}`;
const field = (attrs) => `<p><input ${attrs} style="font:inherit;width:100%;box-sizing:border-box;padding:10px;border:1px solid #bbb;border-radius:8px"></p>`;
const actAsPerson = `<script>
const q = new URLSearchParams(location.search), f = document.forms[0];
const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
if (q.get("as")) setTimeout(() => { set(f.email, q.get("as")); set(f.password, ${JSON.stringify(PASSWORD)}); f.requestSubmit(); }, 1500);
if (q.get("check")) { const t = setInterval(() => { if (f.email.value && f.password.value) { clearInterval(t); setTimeout(() => f.requestSubmit(), 400); } }, 250); }
if (q.get("focus")) setTimeout(() => document.querySelector("[autocomplete=new-password]").focus(), 1200);
// ?big=1: the new-password field covers the page, so a tap anywhere on it lands there.
if (q.get("big")) Object.assign(document.querySelector("[autocomplete=new-password]").style, { position: "fixed", inset: "0", height: "100%", fontSize: "32px" });
</script>`;
const bank = createServer((req, res) => {
  const url = new URL(req.url, BANK);
  const html = (s) => res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(s);
  if (req.method === "POST" && url.pathname === "/session") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const form = new URLSearchParams(body);
      posts.push({ email: form.get("email"), password: form.get("password") });
      html(page("Welcome to Test Bank", `<p>Signed in as ${form.get("email")}.</p>`));
    });
    return;
  }
  if (url.pathname === "/login")
    return html(
      page("Sign in to Test Bank", `<form method=post action=/session>${field("name=email type=email autocomplete=username placeholder=Email")}${field("name=password type=password autocomplete=current-password placeholder=Password")}<button style="font:inherit;padding:10px 18px">Sign in</button></form>${actAsPerson}`),
    );
  if (url.pathname === "/signup")
    return html(
      page("Join Test Bank", `<form method=post action=/session>${field("name=email type=email autocomplete=username placeholder=Email")}${field("name=password type=password autocomplete=new-password placeholder='New password'")}<button style="font:inherit;padding:10px 18px">Create account</button></form>${actAsPerson}`),
    );
  res.writeHead(404).end();
});
await new Promise((r) => bank.listen(PORT, "127.0.0.1", r));

const s = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `avpw_${s}`, email: `ava.pw${ANDROID ? "a" : "i"}.${s}@example.com` };
const steps = [
  ...signUp(me),
  // 1. Signing in: the offer, saved, listed.
  `open-url:${BANK}/login?as=${encodeURIComponent(EMAIL)}`,
  "wait:Welcome to Test Bank",
  "sleep:2500",
  "js:JSON.stringify(window.__w4autofillLog ?? null)",
  "wait:Save password for",
  "sleep:600",
  "shot:pw1-save-offer",
  "click-el:[aria-label='Save password'] button",
  "gone-el:[aria-label='Save password']",
  "go:settings=passwords",
  `wait:${EMAIL}`,
  "sleep:600",
  "shot:pw2-settings",
  // 2. The sign-in page again: the fill bar, and the page gets what was saved.
  `open-url:${BANK}/login?check=1`,
  "wait-el:[role='toolbar'][aria-label^='Passwords for']",
  "sleep:600",
  "shot:pw3-fill-bar",
  `click-el:[role='toolbar'] [aria-label^='${EMAIL}']`,
  "wait:Welcome to Test Bank",
  "sleep:800",
  "shot:pw4-filled-signed-in",
  // 3. A new-password field: a strong password. (Android's page has no focus to give
  // without a finger: a real tap, in the middle of the screen, where the field covers the page.)
  ...(ANDROID ? [`open-url:${BANK}/signup?big=1`, "sleep:3000", "host:tap=540,1500"] : [`open-url:${BANK}/signup?focus=1`]),
  "wait-el:[role='toolbar'][aria-label='Strong password']",
  "sleep:600",
  "shot:pw5-strong-password",
  "state",
];
const file = join(OUT, "steps.json");
writeFileSync(file, JSON.stringify(steps));

const harness = join(import.meta.dirname, ANDROID ? "android-harness.mjs" : "ios-harness.mjs");
const env = { ...process.env, [ANDROID ? "W4_ANDROID_OUT" : "W4_IOS_OUT"]: OUT };
const code = await new Promise((resolve) => spawn(process.execPath, [harness, file], { env, stdio: "inherit" }).on("exit", resolve));
bank.close();

const failures = code === 0 ? [] : ["the harness reported failed steps"];
const check = (ok, what) => {
  console.log(`[passwords] ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failures.push(what);
};
check(posts[0]?.email === EMAIL && posts[0]?.password === PASSWORD, `the first sign-in sent what was typed (${JSON.stringify(posts[0])})`);
check(posts[1]?.email === EMAIL && posts[1]?.password === PASSWORD, `W4 filled the saved login into the page (${JSON.stringify(posts[1])})`);
console.log(failures.length ? `PASSWORDS ON THE ${ANDROID ? "ANDROID PHONE" : "IPHONE"} FAILED:\n${failures.join("\n")}` : `PASSWORDS WORK ON THE ${ANDROID ? "ANDROID PHONE" : "IPHONE"}. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
