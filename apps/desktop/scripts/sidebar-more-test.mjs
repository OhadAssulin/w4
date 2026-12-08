// The sidebar and friends, in the real app:
//  1. the W4 logo's tooltip; a conversation's background, from its name in the header
//  2. Pinned in your order: a website, a folder and a conversation, mixed by dragging
//     (and a pinned folder's Move down)
//  3. the undocked sidebar over a website: the page's snapshot under it, the sidebar on
//     top and getting the mouse; the ⌘K palette over the page too; ⌘\ from the website
//  4. a narrow sidebar: icons only, names in tooltips
//  5. each profile brings back what you had open in it (a website, a conversation)
//  6. ⌘T: Google for a plain keyword, + for a new conversation
//  7. People (by the Agent Store): find someone by their email (only its hash is sent)
//  8. Recent in your order; 9. pin and full screen from the title bar; 10. the title bar docked or
//     undocked (its right-click menu), over a website area too; 11. renaming a group
//   pnpm --filter @w4/desktop build && node scripts/sidebar-more-test.mjs
// Requires Synapse, the API and the crew (Noa, at sign-up).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-sidebar-more");
const USER_DATA = join(HARNESS, "userdata-sidebar-more");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const API = process.env.W4_API_URL ?? "http://localhost:8787";
const stamp = Date.now().toString(36);
const me = `more.${stamp}@example.com`;
const other = { email: `findme.${stamp}@example.com`, name: `Dana Find ${stamp.slice(-4)}` };
const MENU = "[role='menu']";
const PANEL = "[aria-label='Sidebar (undocked)']";

// Someone to find by email: signed up through the API, with a name.
async function makePerson({ email, name }) {
  const post = (url, body, token) =>
    fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }).then((r) => r.json());
  const login = await post(`${API}/auth/email/direct`, { email });
  const mx = await post(`${login.homeserverUrl}/_matrix/client/v3/login`, { type: "org.matrix.login.jwt", token: login.matrixLoginToken });
  const res = await fetch(`${API}/me`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${mx.access_token}` }, body: JSON.stringify({ displayName: name }) });
  if (!res.ok) throw new Error(`couldn't name ${email}: ${res.status}`);
}
await makePerson(other);

const page = (title, color) => `<!doctype html><title>${title}</title><body style='margin:0;font:22px -apple-system'><div style='padding:40px;height:100vh;background:linear-gradient(90deg,${color})'><h1>${title}</h1><p>Text at the left edge of the page.</p></div></body>`;
const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(req.url?.startsWith("/side") ? page("Side page", "#fff3d6,#e1f7e9") : req.url?.startsWith("/two") ? page("Second page", "#e6f4ff,#fdeef4") : page("Wide page", "#f3e9ff,#e8f4ff"));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${server.address().port}/`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "new-room:Paris trip",
  "sleep:300",
  "new-room:Book club",
  "sleep:800",
  // 1. The logo's tooltip, and Paris trip's background.
  "wait-el:[data-tagline='Unfucking The Browsing Experience']",
  // The logo answers the mouse (it's not lost in the window's drag area): its tooltip shows.
  "click-el:[data-tagline]",
  "hover-el:[data-tagline]",
  "wait-tooltip:Unfucking The Browsing Experience",
  "sleep:200",
  "shot:00a-logo-tooltip",
  "unhover-el:[data-tagline]",
  // The W4 menu, by the window's buttons (like Dia).
  "click:W4 menu",
  `wait-el:${MENU}`,
  "sleep:300",
  "shot:00b-w4-menu",
  "key:Escape",
  "room:Paris trip",
  "click:Paris trip: members and details",
  "wait-el:[aria-label='Background']",
  "sleep:300",
  "shot:01-background-picker",
  "click-in:[aria-label='Background']|Dots",
  "wait-el:[data-background]",
  "key:Escape",
  "sleep:500",
  "shot:02-background",
  // 2. Pinned: a website, a folder and Noa, in the order you drag them into.
  `open-url:${SITE}`,
  "wait:Wide page",
  "click:Pin this site (stays in the sidebar, keeps you signed in)",
  "wait-pinned:Noa+site:Wide page",
  "click:Options for Book club",
  `click-in:${MENU}|Add to folder`,
  "type:Folder name=Club",
  "dialog-click:Create folder",
  "wait:Added to Club",
  "click:Options for the Club folder",
  `click-in:${MENU}|Pin to top`,
  "wait-pinned:Noa+site:Wide page+[Club]",
  "drag:folder:Club=>Noa:before",
  "wait-pinned:[Club]+Noa+site:Wide page",
  "drag:site:Wide page=>Noa:before",
  "wait-pinned:[Club]+site:Wide page+Noa",
  "drag:Noa=>site:Wide page:before",
  "wait-pinned:[Club]+Noa+site:Wide page",
  "sleep:400",
  "shot:03-pinned-mixed",
  "click:Options for the Club folder",
  `click-in:${MENU}|Move down`,
  "wait-pinned:Noa+[Club]+site:Wide page",
  // 3. A website stays as you left it: away and back, it isn't reloaded.
  "click:Wide page",
  "wait-view:oldweb",
  "sleep:1500",
  "web-js:window.__w4mark = 'kept'; return 'ok'",
  "room:Paris trip",
  "sleep:800",
  "click:Wide page",
  "wait-view:oldweb",
  "sleep:600",
  "web-js:return window.__w4mark === 'kept' ? 'ok (not reloaded)' : 'failed: the page was reloaded'",
  // Its right-click menu in the sidebar reloads it; the page's own right-click menu has Back, Forward, Reload…
  "context:Wide page",
  `wait-el:${MENU}`,
  "sleep:300",
  "shot:03b-site-menu-reload",
  `click-in:${MENU}|Reload`,
  "sleep:1500",
  "web-js:return window.__w4mark === undefined ? 'ok (reloaded)' : 'failed: not reloaded'",
  "web-menu",
  // ⌘← and ⌘→ in the website: back and forward (not while typing in a field there).
  "web-js:location.href = '/two'; return 'ok'",
  "sleep:1500",
  "web-js:return document.title === 'Second page' ? 'ok' : 'failed: ' + document.title",
  "web-key:Left",
  "sleep:1500",
  "web-js:return document.title === 'Wide page' ? 'ok (back)' : 'failed: still ' + document.title",
  "web-key:Right",
  "sleep:1500",
  "web-js:return document.title === 'Second page' ? 'ok (forward)' : 'failed: ' + document.title",
  "web-js:const i = document.createElement('input'); document.body.append(i); i.focus(); return 'ok'",
  "web-key:Left",
  "sleep:1200",
  "web-js:return document.title === 'Second page' ? 'ok (typing: it stayed)' : 'failed: went to ' + document.title",
  "web-js:document.activeElement.blur(); return 'ok'",
  "web-key:Left",
  "sleep:1500",
  "web-js:return document.title === 'Wide page' ? 'ok (back)' : 'failed: ' + document.title",
  // The address bar: hidden and shown again from the page's right-click menu.
  "web-menu:Hide Address Bar",
  "gone-el:[aria-label='Address']",
  "sleep:400",
  "shot:03c-address-bar-hidden",
  "web-menu:Show Address Bar",
  "wait-el:[aria-label='Address']",
  // Undocked over the website: the page's snapshot under the sidebar.
  "click:Hide the sidebar: it slides out at the left edge (⌘\\)",
  `wait-el:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "sleep:600",
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  "wait-el:[data-page-shot]",
  "sleep:700",
  "shot:04-undocked-over-site",
  `mouseleave:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "gone-el:[data-page-shot]",
  // Again, then the ⌘K palette over the page: its snapshot stays under that too.
  "mouse:3,300",
  `wait-el:${PANEL}[data-open]`,
  "wait-el:[data-page-shot]",
  `mouseleave:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "gone-el:[data-page-shot]",
  "palette:",
  "wait-el:[data-page-shot]",
  "sleep:500",
  "shot:05-palette-over-site",
  "key:Escape",
  "gone-el:[data-page-shot]",
  // Over and over, at different heights: it always opens on top and the page always comes back.
  ...[120, 380, 640, 860].flatMap((y) => [`mouse:2,${y}`, `wait-el:${PANEL}[data-open]`, "wait-el:[data-page-shot]", `mouseleave:${PANEL}`, `gone-el:${PANEL}[data-open]`, "gone-el:[data-page-shot]"]),
  // A conversation's menu from inside it, over the page: the page stays under both until you're done.
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  `context:Paris trip`,
  `wait-el:${MENU}`,
  "wait-el:[data-page-shot]",
  "sleep:400",
  "shot:05b-menu-in-undocked-over-site",
  "key:Escape",
  `gone-el:${MENU}`,
  `mouseleave:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "gone-el:[data-page-shot]",
  // Opening things from it keeps it out (until the cursor leaves): a conversation (no page to cover),
  // then the website again (its fresh snapshot under the sidebar).
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  "click:Paris trip",
  "wait-view:room",
  "sleep:600",
  `wait-el:${PANEL}[data-open]`,
  "gone-el:[data-page-shot]",
  "click:Wide page",
  "wait-view:oldweb",
  "sleep:500",
  `wait-el:${PANEL}[data-open]`,
  "wait-el:[data-page-shot]",
  "sleep:600",
  "shot:05a-opened-from-undocked-still-open",
  `mouseleave:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "gone-el:[data-page-shot]",
  "room:Paris trip",
  "wait-view:room",
  // A room layout's website area: the same, web UI over web UI.
  "click:Edit layout",
  "wait:Editing the layout",
  "click:Split Conversation right",
  `type:Website address=${SITE}side`,
  "dialog-click:Show website",
  "gone-el:[aria-label='What this area shows']",
  "confirm:yes",
  "click:Done",
  "wait:Layout saved",
  "area-wait:1|Side page",
  "sleep:1000",
  // Away and back: the area's page is as you left it (not reloaded).
  "area-web-js:1|window.__w4mark = 'kept'; return 'ok'",
  "room:Book club",
  "sleep:800",
  "room:Paris trip",
  "area-wait:1|Side page",
  "area-web-js:1|return window.__w4mark === 'kept' ? 'ok (not reloaded)' : 'failed: the area reloaded'",
  // In a layout too, the page's right-click menu hides and shows the address bar.
  "wait-el:[aria-label^='Address for']",
  "area-menu:1|Hide Address Bar",
  "gone-el:[aria-label^='Address for']",
  "sleep:500",
  "shot:05d-area-address-bar-hidden",
  "area-menu:1|Show Address Bar",
  "wait-el:[aria-label^='Address for']",
  "mouse:3,420",
  `wait-el:${PANEL}[data-open]`,
  "wait-count:[data-page-shot]=1",
  "sleep:500",
  "shot:05c-undocked-over-website-area",
  `mouseleave:${PANEL}`,
  `gone-el:${PANEL}[data-open]`,
  "gone-el:[data-page-shot]",
  "click:Wide page",
  "wait-view:oldweb",
  "sleep:800",
  // ⌘\ typed into the website docks the sidebar again.
  "web-key:\\",
  `gone-el:${PANEL}`,
  "wait-el:aside[aria-label='Conversations']",
  // 4. Narrow: icons only.
  "room:Paris trip",
  "drag-sidebar:100",
  "wait-el:aside[data-compact]",
  "wait-el:[data-name='Paris trip']",
  "hover-el:[data-name='Paris trip']",
  "wait-tooltip:Paris trip",
  "sleep:200",
  "shot:06b-compact-tooltip",
  "unhover-el:[data-name='Paris trip']",
  // Over a website, the tooltip beside an icon is on top (the page steps aside for its snapshot).
  "click:Wide page",
  "wait-view:oldweb",
  "sleep:800",
  "hover-el:[data-name='Paris trip']",
  "wait-tooltip:Paris trip",
  "wait-el:[data-page-shot]",
  "sleep:300",
  "shot:06c-compact-tooltip-over-site",
  "unhover-el:[data-name='Paris trip']",
  "gone-el:[data-page-shot]",
  "room:Paris trip",
  "wait-view:room",
  "wait-el:[aria-label='Search… (⌘K)']",
  "sleep:600",
  "shot:06-compact",
  "drag-sidebar:300",
  "gone-el:aside[data-compact]",
  // 5. A profile brings back what was open in it.
  "click:New profile",
  "wait:Like a space in Arc",
  "type:Side project=Side project",
  "click:Create profile",
  "wait:Side project is ready",
  `open-url:${SITE}side`,
  "wait:Side page",
  "wait-view:oldweb",
  "sleep:800",
  "click:Personal profile",
  "wait-view:room",
  "view",
  "click:Side project profile",
  "wait-view:oldweb",
  // Side project's own website is the one showing (Wide page is Personal's).
  "wait-el:[data-drop='site'] > button[aria-current='page']",
  "sleep:800",
  "shot:07-side-project-site-back",
  "click:Personal profile",
  "wait-view:room",
  // 6. ⌘T: a plain keyword searches Google; + starts a conversation.
  "key:t",
  "type:Open a person, agent, conversation or website=best pizza in tel aviv",
  "wait-el:[role='option'][data-kind='search'][aria-selected='true']",
  "sleep:400",
  "shot:08-launcher-google",
  "key:Escape",
  "key:t",
  "click-in:[role='dialog'][aria-label='Open']|New conversation",
  "wait-el:[role='dialog'][aria-label='New conversation']",
  "escape",
  // 7. People, by the Agent Store: find someone by email.
  "click:People",
  "wait:Add people",
  `type:Search people=${other.email}`,
  `wait:${other.name}`,
  "sleep:400",
  "shot:09-people-by-email",
  `type:Search people=nobody.${stamp}@example.com`,
  "wait:No one on W4 with that",
  // 8. Recent in your order (new ones above it), and back to latest activity.
  "new-room:Lisbon",
  "sleep:300",
  "new-room:Rome",
  "sleep:1200",
  "room:Rome",
  "wait-view:room",
  "drag:Paris trip=>Rome:after",
  "drag:Lisbon=>Paris trip:after",
  "wait-recent:Rome+Paris trip+Lisbon",
  "drag:Rome=>Lisbon:after",
  "wait-recent:Paris trip+Lisbon+Rome",
  "new-room:Oslo",
  "wait-recent:Oslo+Paris trip+Lisbon+Rome",
  "sleep:500",
  "shot:10-recent-your-order",
  "click:Options for Lisbon",
  `click-in:${MENU}|Sort Recent by activity`,
  "wait-recent-sorted",
  // 9. The title bar, as a website's: pin the conversation, full screen.
  "click:Pin this conversation (to the top of the sidebar)",
  "wait-pinned:Noa+[Club]+site:Wide page+Rome",
  "click:Unpin this conversation",
  "wait-pinned:Noa+[Club]+site:Wide page",
  "click:Full screen (Esc to leave)",
  "gone-el:aside[aria-label='Conversations']",
  "sleep:600",
  "shot:11-conversation-full-screen",
  "click:Leave full screen (Esc)",
  "wait-el:aside[aria-label='Conversations']",
  // 10. The title bar, undocked from its right-click menu: it slides down at the top, tucks back, docks again.
  "context:Rome: members and details",
  `click-in:${MENU}|Hide the title bar (point at the top to see it)`,
  "wait-el:[data-title-bar='undocked']",
  "gone-el:[data-title-bar='undocked'] [data-open]",
  "sleep:500",
  "shot:12-title-bar-hidden",
  "mouse:800,3",
  "wait-el:[data-title-bar='undocked'] [data-open]",
  "sleep:400",
  "shot:13-title-bar-slides-down",
  "mouse:800,600",
  "gone-el:[data-title-bar='undocked'] [data-open]",
  "mouse:800,3",
  "wait-el:[data-title-bar='undocked'] [data-open]",
  // Over a room layout's website area too: the bar is on top of the page (it steps aside for its snapshot).
  "room:Paris trip",
  "area-wait:1|Side page",
  "sleep:800",
  "mouse:800,3",
  "wait-el:[data-title-bar='undocked'] [data-open]",
  "wait-el:[data-page-shot]",
  "sleep:500",
  "shot:14-title-bar-over-website-area",
  "mouse:800,600",
  "gone-el:[data-title-bar='undocked'] [data-open]",
  "gone-el:[data-page-shot]",
  "mouse:800,3",
  "wait-el:[data-title-bar='undocked'] [data-open]",
  "context:Paris trip: members and details",
  `click-in:${MENU}|Keep the title bar shown`,
  "wait-el:[data-title-bar='docked']",
  // 11. Renaming a group: from its menu in the sidebar, and from its title bar.
  "click:Options for Lisbon",
  `click-in:${MENU}|Rename for everyone…`,
  "wait:Rename conversation",
  "type:Conversation name=Lisboa",
  "dialog-click:Save",
  "wait:Renamed to Lisboa",
  "wait-el:[aria-label='Options for Lisboa']",
  "context:Paris trip: members and details",
  `click-in:${MENU}|Rename…`,
  "type:Conversation name=Paris, then Nice",
  "dialog-click:Save",
  "wait-el:[aria-label='Paris, then Nice: members and details']",
  "sleep:500",
  "shot:15-renamed",
  // A named group: who's in it, under its name in the title bar.
  "wait-text-in:header [data-participants]|Just you",
  "modal:new-conversation",
  "type:Search friends and agents=Noa",
  "dialog-click:Noa",
  "type:My next guitar=Trip planning",
  "dialog-click:Create conversation",
  "wait-el:[aria-label='Trip planning: members and details']",
  "wait-text-in:header [data-participants]|Noa",
  "sleep:800",
  "shot:16-group-participants",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "sidebar-more.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `more_${stamp.slice(-5)}`))));

let failed = false;
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      if (/\[harness\].*→ (not found|timeout|no input|still there|failed|unknown|no web page)/i.test(line)) failed = true;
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
console.log(`[sidebar-more] screenshots in ${OUT}`);
console.log(failed ? "[sidebar-more] FAILED" : "[sidebar-more] PASS");
process.exit(failed ? 1 : 0);
