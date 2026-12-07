#!/usr/bin/env node
// Import from another browser, end to end in the real app: fake Chrome and Dia
// profiles (Chrome's real files and schemas, encrypted with a test secret in
// place of the keychain) come in through Settings → Passwords → Import…:
//   Chrome "Personal" → W4 Personal: a login, a never-save site, a sign-in
//     cookie for a local site, bookmarks (one on the bar), history
//   Dia "Personal"    → W4 Personal: the same login with a newer password (it updates)
//   Dia "Work"        → W4 Work: a work login
// Then: the local site sees you signed in (the imported cookie), the dropdown
// fills Dia's newer password, the bar bookmark is a pinned site, ⌘T finds the
// imported history and the other bookmark, Settings lists the never-save site,
// and a second import adds nothing.
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/import-test.mjs
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { electronEnv } from "./electron-env.mjs";
import { makeFakeBrowserHome, TEST_SECRET } from "./lib/fake-chromium-profile.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/import");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.import.${stamp}@example.com` };
const SESSION = `chrome-session-${stamp}`;

const cookiesSeen = [];
const server = createServer((req, res) => {
  const sid = /sid=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? null;
  if (req.url === "/") cookiesSeen.push(sid);
  const body =
    req.url === "/login"
      ? `<form method="post" action="/s"><p><input name="email" autocomplete="username"></p><p><input type="password" name="pw"></p><button>Sign in</button></form>`
      : `<h1>${sid ? `Signed in: ${sid}` : "Not signed in"}</h1>`;
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>Imported site</title><body style="font:16px system-ui;padding:40px">${body}</body>`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}`;
const now = Date.now();

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const home = makeFakeBrowserHome(join(OUT, "Application Support"), [
  {
    id: "chrome",
    profiles: [
      {
        dir: "Default",
        name: "Personal",
        email: "ava@gmail.example",
        logins: [
          { origin: SITE, username: "ava@example.com", password: "chrome-pass-1", modifiedMs: now - 86_400_000 },
          { origin: "https://bank.example", username: "", password: "", never: true },
        ],
        cookies: [{ host: "127.0.0.1", name: "sid", value: SESSION, path: "/", expiresMs: now + 86_400_000 }],
        bookmarks: [
          { url: `${SITE}/docs`, title: "Imported Docs", onBar: true },
          { url: "https://bookmarked-only.example/", title: "Only Bookmarked", onBar: false },
        ],
        history: [{ url: "https://imported-history.example/page", title: "Imported History", visits: 9, lastVisit: now - 3_600_000 }],
      },
    ],
  },
  {
    id: "dia",
    profiles: [
      { dir: "Default", name: "Personal", logins: [{ origin: SITE, username: "ava@example.com", password: "dia-pass-newer", modifiedMs: now }] },
      { dir: "Profile 1", name: "Work", logins: [{ origin: "https://work.example", username: "ava@work.example", password: "work-pass" }] },
    ],
  },
]);

const BOX = "type:Open a person, agent, conversation or website";
const steps = [
  ...signUp(me),
  "go:settings=passwords",
  "wait:W4 Passwords",
  "click:Import…",
  "wait:Chrome · Personal",
  "click:Dia · Personal",
  "click:Dia · Work",
  "shot:1-import",
  "click:Import",
  "wait:new password",
  "shot:2-summary",
  "pw-vault",
  // The imported sign-in: the site sees the cookie.
  `open-url:${SITE}/`,
  "sleep:1500",
  "web-js:return document.body.innerText",
  // Dia's newer password is the one that fills.
  `open-url:${SITE}/login`,
  "sleep:1500",
  "pw-click:input[name=email]",
  "sleep:600",
  "pw-dropdown",
  "pw-pick:ava@example.com",
  "sleep:400",
  "web-js:return document.querySelector('[name=pw]').value",
  // The bookmarks bar's site is pinned; ⌘T finds history and bookmarks.
  "wait:Imported Docs",
  "key:t",
  "sleep:300",
  `${BOX}=imported-hist`,
  "sleep:600",
  "completion",
  "key:Escape",
  "key:t",
  "sleep:300",
  `${BOX}=bookmarked-o`,
  "sleep:600",
  "completion",
  "key:Escape",
  // Never-save sites came too; a second import adds nothing.
  "go:settings=passwords",
  "wait:bank.example",
  "click:Import…",
  "wait:Chrome · Personal",
  "click:Dia · Personal",
  "click:Dia · Work",
  "click:Import",
  "wait:already here",
  "shot:3-again",
  "pw-vault",
];
const script = join(OUT, "steps.json");
writeFileSync(script, JSON.stringify(steps));
const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: join(OUT, "userdata"), W4_HARNESS_SCRIPT: script, W4_IMPORT_HOME: home, W4_IMPORT_TEST_SECRET: TEST_SECRET };
delete env.W4_API_URL;
delete env.W4_HOMESERVER_URL;
const results = [];
const failures = [];
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const read = (d) => {
    for (const line of d.toString().split("\n")) {
      if (!/\[harness\]|\[renderer:error\]|\[vault\]|\[passwords\]/.test(line)) continue;
      console.log(line);
      if (line.includes("[harness]")) results.push(line);
      if (/→ (not found|no input|timeout|no room|phase is|error:|no web page|unknown)/.test(line)) failures.push(line);
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  child.on("exit", resolve);
});
server.close();

const step = (prefix, n = 1) => results.filter((l) => l.includes(`] ${prefix}`))[n - 1] ?? "";
const expect = (what, ok) => {
  console.log(`${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failures.push(what);
};
const host = new URL(SITE).host;
/** What the n-th pw-vault step listed. */
const vaultText = (n) => step("pw-vault", n).split(" → ")[1]?.replace(/ \(\d+ ms\)$/, "") ?? "";
const vault = vaultText(1);
expect("passwords: Chrome's and Dia's into Personal, Dia Work's into Work", vault.includes(`${host} ava@example.com (personal)`) && vault.includes("work.example ava@work.example (work)"));
expect("sign-ins: the site sees Chrome's session cookie", cookiesSeen.includes(SESSION) && step("web-js:", 1).includes(`Signed in: ${SESSION}`));
expect("Dia's newer password wins", step("web-js:", 2).includes("dia-pass-newer"));
expect("the bar bookmark is a pinned site", step("wait:Imported Docs").includes("ok"));
expect("⌘T finds imported history", step("completion", 1).includes("ory.example"));
expect("⌘T finds an imported bookmark", step("completion", 2).includes("nly.example"));
expect("never-save sites came in", step("wait:bank.example").includes("ok"));
expect("a second import adds nothing", vault !== "" && vaultText(2) === vault);
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `IMPORT WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
