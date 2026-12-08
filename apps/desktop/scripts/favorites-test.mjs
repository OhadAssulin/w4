// Favorites, Recent's new messages and quiet websites, in the real app (the mouse):
//  1. favorites: from a row's menu, by dragging (a chat, a website: it's pinned too),
//     the grid's columns (3, then 2 by 2, then rows of 3), six at most, reordering,
//     out to Pinned (its menu) and to Recent (dragging)
//  2. Recent in your order: a chat with a new message goes back to the top
//  3. a new message in Pinned shows its count there and doesn't move it; on a favorite, on its corner
//  4. "Rename…" a favorite, a chat (then "Reset name") and an open website: only you see it
//  5. Settings → Conversations: "Delete quiet chats" and "Delete quiet websites" (7 days);
//     as if 8 days from now, the open website closes and the favorite one stays
//   pnpm --filter @w4/desktop build && node scripts/favorites-test.mjs
// Requires Synapse, the API and the crew (Noa, at sign-up, answers).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-favorites");
const USER_DATA = join(HARNESS, "userdata-favorites");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `favs.${stamp}@example.com`;
const MENU = "[role='menu']";
const addFavorite = (name) => [`click:Options for ${name}`, `click-in:${MENU}|Add to favorites`];

const server = createServer((req, res) => {
  const title = req.url?.startsWith("/news") ? "News Test" : "Mail Test";
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>${title}</title><h1 style='font:20px system-ui'>${title}</h1>`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://localhost:${server.address().port}`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "wait-conv-clock",
  ...["Alpha", "Bravo", "Charlie", "Delta", "Echo"].flatMap((n) => [`new-room:${n}`, "sleep:300"]),
  `open-url:${SITE}/mail`,
  "wait:Mail Test",
  `open-url:${SITE}/news`,
  "wait:News Test",
  "room:Echo",
  "sleep:800",
  "wait-pinned:Noa",
  // 1. From a row's menu; then by dragging next to it, a chat and a website.
  ...addFavorite("Alpha"),
  "wait-favorites:Alpha",
  "drag:Bravo=>fav:Alpha:after",
  "wait-favorites:Alpha+Bravo",
  "drag-hold:site:Mail Test=>fav:Alpha:before",
  "sleep:300",
  "shot:01-dragging-a-website-in",
  "drag-release",
  "wait-favorites:site:Mail Test+Alpha+Bravo",
  "sleep:500",
  "shot:02-three-in-a-row",
  "drag:Charlie=>fav:Bravo:after",
  "wait-favorites:site:Mail Test+Alpha+Bravo+Charlie",
  "sleep:500",
  "shot:03-two-by-two",
  "drag:Delta=>fav:Charlie:after",
  ...addFavorite("Echo"),
  "wait-favorites:site:Mail Test+Alpha+Bravo+Charlie+Delta+Echo",
  // Six at most.
  ...addFavorite("News Test"),
  "wait:Favorites are full",
  "sleep:500",
  "shot:04-six",
  // Reorder; out to Pinned (first) from its menu; out to Recent by dragging.
  "drag:fav:Echo=>fav:Mail Test:before",
  "wait-favorites:Echo+site:Mail Test+Alpha+Bravo+Charlie+Delta",
  "context:Delta",
  `click-in:${MENU}|Remove from favorites`,
  "wait-pinned:Delta+Noa",
  "drag:fav:Charlie=>zone:recent",
  "wait-favorites:Echo+site:Mail Test+Alpha+Bravo",
  "sleep:500",
  "shot:05-after-taking-two-out",
  // 2. Recent in your order, then a new message in the one at the bottom.
  "new-room:Foxtrot",
  "sleep:500",
  "drag:Foxtrot=>site:News Test:after",
  "recent-order",
  "room:Foxtrot",
  "type:Message everyone…=Back to the top",
  "key:Enter",
  "sent",
  "sleep:800",
  "recent-order",
  // 3. Noa (pinned) answers while you're elsewhere: a count, and it stays where it is.
  "room:Noa",
  "type:Message Noa…=Say hello in three words",
  "key:Enter",
  "sent",
  "room:Echo",
  "wait-unread:Noa",
  "pinned-order",
  "sleep:500",
  "shot:06-pinned-unread",
  // On a favorite: on its corner.
  "drag:Noa=>fav:Bravo:after",
  "wait-favorites:Echo+site:Mail Test+Alpha+Bravo+Noa",
  "room:Noa",
  "type:Message Noa…=And three more words",
  "key:Enter",
  "sent",
  "room:Echo",
  "wait-unread:Noa",
  "wait-el:[data-fav-unread]",
  "sleep:500",
  "shot:07-favorite-unread",
  // Your names for tabs (only you see them): a favorite, a chat in Recent (then its own again), an open website.
  "context:Bravo",
  `click-in:${MENU}|Rename…`,
  "wait:Only you see this name",
  "type:Tab name=Bravo (mine)",
  "dialog-click:Save",
  "gone-el:[role='dialog']",
  "wait-el:[data-fav-key] [aria-label='Bravo (mine)']",
  "click:Options for Foxtrot",
  `click-in:${MENU}|Rename…`,
  "type:Tab name=Weekend plans",
  "dialog-click:Save",
  "gone-el:[role='dialog']",
  "wait-el:[aria-label='Options for Weekend plans']",
  "click:Options for News Test",
  `click-in:${MENU}|Rename…`,
  "type:Tab name=Morning news",
  "dialog-click:Save",
  "gone-el:[role='dialog']",
  "wait-el:[aria-label='Options for Morning news']",
  "sleep:400",
  "shot:07b-renamed",
  "click:Options for Weekend plans",
  `click-in:${MENU}|Reset name`,
  "wait-el:[aria-label='Options for Foxtrot']",
  // 4. Settings, then quiet websites as if 8 days from now.
  "go:settings=conversations",
  "wait:Delete quiet websites",
  "wait:close after 7 days without being used",
  "sleep:400",
  "shot:08-settings",
  "auto-delete-in:8",
  "wait:Closed 1 website not used in 7 days",
  "sleep:500",
  "shot:09-closed",
  "favorites-order",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "favorites.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `favs_${stamp.slice(-5)}`))));

let failed = false;
const results = new Map();
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*→ (not found|timeout|no input|still there|failed|unknown)/i.test(line)) failed = true;
      const m = /\[harness\] (.+?) → (.*) \(\d+ ms\)$/.exec(line);
      if (m) results.set(m[1], [...(results.get(m[1]) ?? []), m[2]]);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
server.close();

const check = (ok, what) => {
  console.log(`[favorites] ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};
const [placed, after] = results.get("recent-order") ?? [];
check(placed && placed.split("+")[0] !== "Foxtrot", `Foxtrot placed below the top (${placed})`);
check(after?.split("+")[0] === "Foxtrot", `a new message puts it back at the top (${after})`);
check(results.get("pinned-order")?.[0] === "Delta+Noa", `Noa's answer doesn't move it in Pinned (${results.get("pinned-order")})`);
check((results.get("auto-delete-in:8")?.[0] ?? "").includes("closed: News Test"), `the quiet open website closes (${results.get("auto-delete-in:8")})`);
check(results.get("favorites-order")?.[0] === "Echo+site:Mail Test+Alpha+Bravo+Noa", `the favorite website stays (${results.get("favorites-order")})`);
console.log(`[favorites] screenshots in ${OUT}`);
console.log(failed ? "[favorites] FAILED" : "[favorites] PASS");
process.exit(failed ? 1 : 0);
