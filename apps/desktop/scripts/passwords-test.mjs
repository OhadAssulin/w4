#!/usr/bin/env node
// W4 Passwords end to end, in the real app: two local test sites (two origins)
// with a form sign-in, a single-page-app sign-in, a sign-up form, a sign-in in
// a same-origin iframe, and one in a cross-origin iframe. The servers record
// what each sign-in sent, so the test checks what W4 filled. Steps:
//   1. sign in → "Save password?" → Save (it's in the vault)
//   2. a wrong password (the login page comes back) → no offer
//   3. the dropdown under the field → pick → the form sends the saved password
//   4. ↓ Enter in the page pick it too
//   5. a changed password → "Update your password?" → Update
//   6. sign up: "Use a strong password" fills both fields → save it
//   7. a same-origin iframe gets the dropdown and the fill
//   8. a login added in Settings → the address bar's key → fills a cross-origin iframe
//   9. a single-page-app sign-in (the form goes away) → offer → Never → no more offers
//  10. Settings → Passwords lists them; Show shows the updated password
// The servers' logs are printed at the end.
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/passwords-test.mjs
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/passwords");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.pw.${stamp}@example.com` };

const page = (title, body) => `<!doctype html><title>${title}</title><body style="font:16px system-ui;padding:40px">${body}</body>`;
const loginForm = (action, error = "") =>
  `${error}<form method="post" action="${action}"><p><input name="email" autocomplete="username" placeholder="Email"></p><p><input type="password" name="pw" autocomplete="current-password" placeholder="Password"></p><p><button>Sign in</button></p></form>`;
const SPA = `<div id="app"><p><input name="user" placeholder="Username"></p><p><input type="password" name="secret"></p><p><span role="button" id="go" style="padding:6px;border:1px solid">Log in</span></p></div>
<script>document.getElementById("go").onclick = async () => { const u = document.querySelector("[name=user]").value, p = document.querySelector("[name=secret]").value;
await fetch("/api/login", { method: "POST", body: JSON.stringify({ u, p }) }); document.getElementById("app").innerHTML = "<h1>Welcome " + u + "</h1>"; };</script>`;
const SIGNUP = `<form method="post" action="/register"><p><input name="email" type="email" placeholder="Email"></p><p><input type="password" name="new" autocomplete="new-password" minlength="12"></p><p><input type="password" name="confirm" autocomplete="new-password"></p><p><button>Create account</button></p></form>`;

/** One test site; `seen` collects what its sign-ins sent. */
function site(name) {
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const html = (title, b) => res.writeHead(200, { "content-type": "text/html" }).end(page(title, b));
      const form = Object.fromEntries(new URLSearchParams(body));
      if (req.url === "/login" || req.url === "/inner") return html(`${name} login`, loginForm("/session"));
      if (req.url === "/session" && req.method === "POST") {
        seen.push({ email: form.email, pw: form.pw });
        if (form.pw === "wrong-pass") return html(`${name} login`, loginForm("/session", "<p>Wrong password</p>"));
        return res.writeHead(302, { location: "/home" }).end();
      }
      if (req.url === "/register" && req.method === "POST") {
        seen.push({ email: form.email, pw: form.new, confirm: form.confirm });
        return res.writeHead(302, { location: "/home" }).end();
      }
      if (req.url === "/api/login") {
        seen.push(JSON.parse(body || "{}"));
        return res.writeHead(200, { "content-type": "application/json" }).end("{}");
      }
      if (req.url === "/home") return html(`${name} home`, "<h1>Signed in</h1>");
      if (req.url === "/signup") return html(`${name} sign up`, SIGNUP);
      if (req.url === "/spa") return html(`${name} app`, SPA);
      if (req.url === "/frame") return html(`${name} framed`, `<h1>Framed</h1><iframe src="/inner" style="width:600px;height:320px;border:1px solid"></iframe>`);
      if (req.url?.startsWith("/xframe")) return html(`${name} xframed`, `<h1>Cross-origin frame</h1><iframe src="${decodeURIComponent(req.url.split("?to=")[1] ?? "")}" style="width:600px;height:320px;border:1px solid"></iframe>`);
      res.writeHead(404).end();
    });
  });
  return { server, seen };
}

const a = site("Alpha");
const b = site("Beta");
await new Promise((r) => a.server.listen(0, "127.0.0.1", r));
await new Promise((r) => b.server.listen(0, "localhost", r));
const A = `http://127.0.0.1:${a.server.address().port}`;
const B = `http://localhost:${b.server.address().port}`;
const EMAIL = "ava@example.com";

const signIn = (base, pw) => [`open-url:${base}/login`, "sleep:1500", `pw-type:input[name=email]|${EMAIL}`, `pw-type:input[name=pw]|${pw}`, "pw-click:button", "sleep:2600"];
const steps = [
  ...signUp(me),
  // 1. Save after signing in.
  ...signIn(A, "first-pass-1"),
  "wait:Save password for",
  "shot:1-save-offer",
  "click:Save",
  "sleep:600",
  "pw-vault",
  // 2. A wrong password: the login page comes back, so nothing is offered.
  ...signIn(A, "wrong-pass"),
  "gone:Update your password for",
  "gone:Save password for",
  // 3. The dropdown, then the fill.
  `open-url:${A}/login`,
  "sleep:1500",
  "pw-click:input[name=email]",
  "sleep:600",
  "pw-dropdown",
  "shot:2-dropdown",
  `pw-pick:${EMAIL}`,
  "sleep:400",
  "web-js:return document.querySelector('[name=email]').value + ' / ' + document.querySelector('[name=pw]').value",
  "pw-click:button",
  "sleep:2600",
  "gone:Save password for",
  // 4. The keyboard: ↓ Enter in the page.
  `open-url:${A}/login`,
  "sleep:1500",
  "pw-click:input[name=pw]",
  "sleep:500",
  "pw-key:ArrowDown",
  "pw-key:Enter",
  "sleep:400",
  "web-js:return document.querySelector('[name=email]').value + ' / ' + document.querySelector('[name=pw]').value",
  // 5. A changed password: update it.
  ...signIn(A, "second-pass-2"),
  "wait:Update your password for",
  "click:Update",
  "sleep:600",
  // 6. Sign up with a strong password.
  `open-url:${A}/signup`,
  "sleep:1500",
  "pw-type:input[name=email]|new.user@example.com",
  "pw-click:input[name=new]",
  "sleep:600",
  "pw-dropdown",
  "shot:3-strong-password",
  "pw-pick:Use a strong password",
  "sleep:500",
  "web-js:const a = document.querySelector('[name=new]').value, b = document.querySelector('[name=confirm]').value; return a.length + ' chars, same: ' + (a === b)",
  "wait:Save the strong password for",
  "pw-click:button",
  "sleep:2600",
  "click:Save",
  "sleep:600",
  // 7. A same-origin iframe.
  `open-url:${A}/frame`,
  "sleep:2000",
  "pw-click:frame>>input[name=email]",
  "sleep:600",
  "pw-dropdown",
  `pw-pick:${EMAIL}`,
  "sleep:400",
  "web-js:const d = document.querySelector('iframe').contentDocument; return d.querySelector('[name=email]').value + ' / ' + d.querySelector('[name=pw]').value",
  // 8. Add a login in Settings, then the key fills a cross-origin iframe.
  "go:settings=passwords",
  "wait:W4 Passwords",
  "click:Add",
  `type:Website=${B}`,
  "type:Username=xo@example.com",
  "type:Password=xo-pass-3",
  "click:Save",
  "sleep:600",
  `open-url:${A}/xframe?to=${encodeURIComponent(`${B}/login`)}`,
  "sleep:2500",
  "click:Passwords for this site",
  "sleep:600",
  "pw-dropdown",
  "shot:4-key",
  "pw-pick:xo@example.com",
  "sleep:400",
  "pw-frame-js:return document.querySelector('[name=email]').value + ' / ' + document.querySelector('[name=pw]').value",
  // (The hidden harness window's offscreen rendering doesn't route mouse clicks into
  // out-of-process iframes, so the frame's own button is clicked from inside it.)
  "pw-frame-js:document.querySelector('button').click(); return 'clicked'",
  "sleep:2000",
  // 9. A single-page-app sign-in: the form goes away → offer → Never.
  `open-url:${B}/spa`,
  "sleep:1500",
  "pw-type:input[name=user]|spa-user",
  "pw-type:input[name=secret]|spa-pass-4",
  "pw-click:#go",
  "sleep:1500",
  "wait:Save password for",
  "click:Never for this site",
  "sleep:600",
  `open-url:${B}/spa`,
  "sleep:1500",
  "pw-type:input[name=user]|spa-user",
  "pw-type:input[name=secret]|spa-pass-5",
  "pw-click:#go",
  "sleep:2500",
  "gone:Save password for",
  // 10. Settings → Passwords.
  "pw-vault",
  "go:settings=passwords",
  "wait:W4 Passwords",
  "click:ava@example.com",
  "click:Show",
  "wait:second-pass-2",
  "shot:5-settings",
  "pw-dropdown",
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const script = join(OUT, "steps.json");
writeFileSync(script, JSON.stringify(steps));
const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: join(OUT, "userdata"), W4_HARNESS_SCRIPT: script };
delete env.W4_API_URL;
delete env.W4_HOMESERVER_URL;
const results = [];
const failures = [];
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const read = (d) => {
    for (const line of d.toString().split("\n")) {
      if (!/\[harness\]|\[renderer:error\]|\[autofill\]|\[vault\]|\[passwords\]/.test(line)) continue;
      console.log(line);
      if (line.includes("[harness]")) results.push(line);
      if (/→ (not found|no input|timeout|no room|phase is|error:|no web page|unknown)/.test(line)) failures.push(line);
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  child.on("exit", resolve);
});
a.server.close();
b.server.close();
console.log("Alpha saw:", JSON.stringify(a.seen));
console.log("Beta saw:", JSON.stringify(b.seen));

const step = (prefix, n = 1) => results.filter((l) => l.includes(`] ${prefix}`))[n - 1] ?? "";
const expect = (what, ok) => {
  console.log(`${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failures.push(what);
};
expect("1. saved after signing in", step("pw-vault").includes(`ava@example.com (personal)`));
expect("2. a wrong password offers nothing", a.seen[1]?.pw === "wrong-pass" && !step("gone:Save password for").includes("timeout"));
expect("3. the dropdown lists the login", step("pw-dropdown").includes(`shown: W4 Passwords | ${EMAIL} | Manage passwords…`));
expect("3. picking fills the form", step("web-js:", 1).includes(`${EMAIL} / first-pass-1`) && a.seen[2]?.pw === "first-pass-1");
expect("4. ↓ Enter fills it", step("web-js:", 2).includes(`${EMAIL} / first-pass-1`));
expect("5. a changed password is updated", a.seen[3]?.pw === "second-pass-2" && step("click:Update").includes("ok"));
expect("6. a strong password fills both fields", /\b20 chars, same: true/.test(step("web-js:", 3)) && a.seen[4]?.pw === a.seen[4]?.confirm && (a.seen[4]?.pw ?? "").length === 20);
expect("7. a same-origin iframe is filled", step("web-js:", 4).includes(`${EMAIL} / second-pass-2`));
expect("8. the key fills a cross-origin iframe", step("pw-frame-js").includes("xo@example.com / xo-pass-3"));
expect("8. and its sign-in sends it", b.seen.some((s) => s.email === "xo@example.com" && s.pw === "xo-pass-3"));
expect("9. never for this site: no more offers", b.seen.filter((s) => s.u === "spa-user").length === 2 && !step("gone:Save password for", 3).includes("timeout"));
expect("10. Settings shows the updated password", step("wait:second-pass-2").includes("ok"));
expect("the vault has the three logins", ["ava@example.com (personal)", "new.user@example.com (personal)", "xo@example.com (personal)"].every((s) => step("pw-vault", 2).includes(s)) && !step("pw-vault", 2).includes("spa-user"));
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `W4 PASSWORDS WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
