#!/usr/bin/env node
// The README's screenshots, from the real app with made-up data: Noa answering
// with an app, the Agent Store, importing from Chrome and Dia, Settings →
// Passwords, and W4 Passwords on a demo website (the fill dropdown, a strong
// password, the save bar). Saved to docs/screenshots/.
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/readme-shots.mjs
// Requires the local stack (Synapse, the API) and the crew running (`pnpm start` in its repo).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { electronEnv } from "./electron-env.mjs";
import { makeFakeBrowserHome, TEST_SECRET } from "./lib/fake-chromium-profile.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/readme-shots");
const DOCS = join(ROOT, "../../docs/screenshots");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Maya Roth", handle: `maya_${stamp}`, email: `maya.${stamp}@example.com` };

// A demo website that looks like one: a sign-in page, a sign-up page, a dashboard.
const STYLE = `*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 -apple-system,system-ui,sans-serif;color:#1d2433;
background:radial-gradient(1200px 600px at 10% -10%,#e7e9ff,transparent),radial-gradient(900px 500px at 110% 110%,#ffe8dc,transparent),#f7f7fb}
.card{width:380px;padding:36px 34px;background:#fff;border-radius:18px;box-shadow:0 24px 60px -30px rgba(40,40,90,.35),0 1px 2px rgba(0,0,0,.04)}
.logo{display:flex;align-items:center;gap:10px;font-weight:700;font-size:18px;margin-bottom:22px}.logo i{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#6d5efc,#ff8a65)}
h1{font-size:22px;margin:0 0 4px}p{margin:0 0 22px;color:#6b7385}label{display:block;font-size:13px;font-weight:600;margin:14px 0 6px;color:#3b4252}
input{width:100%;height:42px;padding:0 12px;border:1px solid #dadde8;border-radius:10px;font:inherit;outline:none}input:focus{border-color:#6d5efc;box-shadow:0 0 0 3px #e9e6ff}
button{margin-top:22px;width:100%;height:44px;border:0;border-radius:10px;background:#1d2433;color:#fff;font:600 15px/1 inherit;cursor:pointer}small{display:block;margin-top:16px;color:#8a91a3;text-align:center}`;
const shell = (title, body) => `<!doctype html><title>${title}</title><style>${STYLE}</style><body>${body}</body>`;
const LOGIN = shell("Acme Cloud · Sign in", `<form class="card" method="post" action="/session"><div class="logo"><i></i>Acme Cloud</div><h1>Welcome back</h1><p>Sign in to your workspace.</p>
<label>Email</label><input name="email" autocomplete="username"><label>Password</label><input type="password" name="password" autocomplete="current-password"><button>Sign in</button><small>No account? Create one</small></form>`);
const SIGNUP = shell("Acme Cloud · Create account", `<form class="card" method="post" action="/register"><div class="logo"><i></i>Acme Cloud</div><h1>Create your account</h1><p>Free for teams up to 10.</p>
<label>Email</label><input name="email" type="email"><label>Password</label><input type="password" name="new" autocomplete="new-password"><label>Confirm password</label><input type="password" name="confirm" autocomplete="new-password"><button>Create account</button></form>`);
const HOME = shell("Acme Cloud · Workspace", `<div class="card"><div class="logo"><i></i>Acme Cloud</div><h1>You're in</h1><p>Your workspace is ready.</p></div>`);
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    if (req.method === "POST") return res.writeHead(302, { location: "/workspace" }).end();
    const page = req.url === "/signup" ? SIGNUP : req.url === "/workspace" ? HOME : LOGIN;
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ACME = `http://127.0.0.1:${server.address().port}`;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const day = 86_400_000;
const now = Date.now();
const login = (origin, username, i) => ({ origin, username, password: `demo-${i}-${stamp}`, modifiedMs: now - i * day });
const home = makeFakeBrowserHome(join(OUT, "Application Support"), [
  {
    id: "chrome",
    profiles: [
      {
        dir: "Default",
        name: "Personal",
        email: "maya@gmail.example",
        logins: [
          login(ACME, "maya@example.com", 1),
          login("https://github.com", "maya-roth", 2),
          login("https://www.figma.com", "maya@example.com", 3),
          login("https://www.notion.so", "maya@example.com", 4),
          login("https://www.airbnb.com", "maya@example.com", 5),
          login("https://news.ycombinator.com", "mayar", 6),
        ],
        cookies: [],
        bookmarks: [
          { url: "https://news.ycombinator.com/", title: "Hacker News", onBar: true },
          { url: "https://en.wikipedia.org/", title: "Wikipedia", onBar: true },
        ],
        history: [{ url: "https://developer.mozilla.org/", title: "MDN Web Docs", visits: 12, lastVisit: now - day }],
      },
    ],
  },
  {
    id: "dia",
    profiles: [
      { dir: "Default", name: "Personal", logins: [login("https://www.spotify.com", "maya@example.com", 7)] },
      { dir: "Profile 1", name: "Work", logins: [login("https://linear.app", "maya@studio.example", 8), login("https://app.slack.com", "maya@studio.example", 9)] },
    ],
  },
]);

const NOA_ASK = "Compare three espresso machines under $500 for a beginner. Put them in a shortlist app.";
const steps = [
  ...signUp(me),
  // Noa answers with an app.
  "room:Noa",
  "sleep:1500",
  `type:Message Noa…=${NOA_ASK}`,
  "key:Enter",
  "sent",
  "wait:Open app",
  "sleep:3000",
  "gone-el:[data-typing]",
  "gone-el:[data-typing]",
  "sleep:5000",
  "shot:agent-app",
  // The Agent Store.
  "go:store",
  "wait:Contract Reviewer",
  "sleep:2000",
  "shot:agent-store",
  // Import from Chrome and Dia, then Settings → Passwords.
  "go:settings=passwords",
  "wait:W4 Passwords",
  "click:Import…",
  "wait:Chrome · Personal",
  "click:Dia · Personal",
  "click:Dia · Work",
  "sleep:600",
  "shot:import",
  "click:Import",
  "wait:new password",
  "click:Done",
  "sleep:800",
  "shot:passwords",
  // W4 Passwords on a website: the dropdown, a strong password, the save bar.
  `open-url:${ACME}/login`,
  "sleep:2500",
  "pw-click:input[name=email]",
  "sleep:1200",
  "shot:autofill",
  "pw-key:Escape",
  `open-url:${ACME}/signup`,
  "sleep:2500",
  "pw-type:input[name=email]|maya.roth@example.com",
  "pw-click:input[name=new]",
  "sleep:1200",
  "shot:strong-password",
  "pw-pick:Use a strong password",
  "sleep:600",
  "pw-click:button",
  "sleep:2500",
  "wait:Save the strong password for",
  "sleep:800",
  "shot:save-bar",
];
const script = join(OUT, "steps.json");
writeFileSync(script, JSON.stringify(steps));
const env = { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: join(OUT, "userdata"), W4_HARNESS_SCRIPT: script, W4_IMPORT_HOME: home, W4_IMPORT_TEST_SECRET: TEST_SECRET };
delete env.W4_API_URL;
delete env.W4_HOMESERVER_URL;
let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const read = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*→ (not found|timeout|no input|no room|error:)/.test(line)) failed = true;
    }
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  child.on("exit", resolve);
});
server.close();

mkdirSync(DOCS, { recursive: true });
for (const name of ["agent-app", "agent-store", "import", "passwords", "autofill", "strong-password", "save-bar"]) {
  const file = join(OUT, `${name}.png`);
  if (existsSync(file)) copyFileSync(file, join(DOCS, `${name}.png`));
}
console.log(failed ? "[readme-shots] something didn't go as planned (see above)" : `[readme-shots] done: ${DOCS}`);
process.exit(failed ? 1 : 0);
