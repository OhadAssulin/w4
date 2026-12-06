#!/usr/bin/env node
// The desktop's newer sidebar features on the iPhone and Android (the real apps),
// a fresh account on each:
//  1. a conversation's background, from its name in the header
//  2. Pinned in your order: a folder pinned, then dragged with a finger above Noa
//  3. People (by the Agent Store): find someone by their email
//  4. the open box (the search field on a phone): Google for a plain keyword, + for a conversation
//  5. Recent in your order (finger drags); pinning from a conversation's title bar
//  6. renaming a group (press and hold it)
//   node apps/mobile/scripts/sidebar-phone-test.mjs [iphone|android|both]
// Needs the stack, API, the crew, EMAIL_SIGNIN=direct, a booted Simulator and/or emulator.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";
import { failures, phone } from "./lib/devices.mjs";

const OUT = join(import.meta.dirname, "../.harness/sidebar-phone");
mkdirSync(OUT, { recursive: true });
const which = process.argv[2] ?? "both";
const API = process.env.W4_API_URL ?? "http://localhost:8787";
const s = Date.now().toString(36).slice(-5);
const other = { email: `findme.phone.${s}@example.com`, name: `Dana Phone ${s}` };
const MENU = "[role='menu']";
const f = failures("sidebar-phone");

// Someone to find by email: signed up through the API, with a name.
async function makePerson({ email, name }) {
  const post = (url, body) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
  const login = await post(`${API}/auth/email/direct`, { email });
  const mx = await post(`${login.homeserverUrl}/_matrix/client/v3/login`, { type: "org.matrix.login.jwt", token: login.matrixLoginToken });
  const res = await fetch(`${API}/me`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${mx.access_token}` }, body: JSON.stringify({ displayName: name }) });
  if (!res.ok) throw new Error(`couldn't name ${email}: ${res.status}`);
}
await makePerson(other);

const tour = (k) => [
  ...signUp({ name: "Ava Stone", handle: `side${k[0]}_${s}`, email: `ava.side.${k}.${s}@example.com` }),
  "new-room:Paris trip",
  "sleep:300",
  "new-room:Book club",
  "sleep:1000",
  // 1. Paris trip's background.
  "room:Paris trip",
  "click:Paris trip: members and details",
  "wait-el:[aria-label='Background']",
  "sleep:500",
  `shot:${k}-1-background-picker`,
  "click-in:[aria-label='Background']|Dawn",
  "wait-el:[data-background]",
  "key:Escape",
  "sleep:800",
  `shot:${k}-2-background`,
  // Its title bar pins it (as a website's does): the list shows it pinned (a phone shows one screen at a time).
  "click:Pin this conversation (to the top of the sidebar)",
  "go:home",
  "wait-pinned:Noa+Paris trip",
  "room:Paris trip",
  "click:Unpin this conversation",
  "go:home",
  "wait-pinned:Noa",
  "room:Paris trip",
  "go:home",
  "wait-view:home",
  // 2. A folder, pinned, then dragged above Noa with a finger (hold, then move).
  "hold:Book club",
  `click-in:${MENU}|Add to folder`,
  "type:Folder name=Club",
  "dialog-click:Create folder",
  "wait:Added to Club",
  "hold:Club folder, open",
  `click-in:${MENU}|Pin to top`,
  "wait-pinned:Noa+[Club]",
  "drag:folder:Club=>Noa:before",
  "wait-pinned:[Club]+Noa",
  "sleep:800",
  `shot:${k}-3-pinned-order`,
  // 3. People: find someone by email.
  "click:People",
  "wait:Add people",
  `type:Search people=${other.email}`,
  `wait:${other.name}`,
  "sleep:500",
  `shot:${k}-4-people-by-email`,
  "go:home",
  "wait-view:home",
  // 4. The open box: a plain keyword is a Google search; + starts a conversation.
  "click:Search, ask, open…",
  "type:Open a person, agent, conversation or website=best pizza in tel aviv",
  "wait-el:[role='option'][data-kind='search'][aria-selected='true']",
  "sleep:500",
  `shot:${k}-5-open-box`,
  "click-in:[role='dialog'][aria-label='Open']|New conversation",
  "wait-el:[role='dialog'][aria-label='New conversation']",
  "escape",
  // 5. Recent in your order, with a finger: new ones above it.
  "new-room:Lisbon",
  "sleep:300",
  "new-room:Rome",
  "sleep:1200",
  "go:home",
  "wait-view:home",
  "drag:Paris trip=>Rome:after",
  "drag:Lisbon=>Paris trip:after",
  "wait-recent:Rome+Paris trip+Lisbon",
  "drag:Rome=>Lisbon:after",
  "wait-recent:Paris trip+Lisbon+Rome",
  "sleep:600",
  `shot:${k}-6-recent-your-order`,
  // 6. Renaming a group: press and hold it in the list.
  "hold:Lisbon",
  `click-in:${MENU}|Rename…`,
  "type:Conversation name=Lisboa",
  "dialog-click:Save",
  "wait:Renamed to Lisboa",
  "wait-recent:Paris trip+Lisboa+Rome",
  "state",
];

for (const kind of which === "both" ? ["iphone", "android"] : [which]) {
  if (!f.failed) await phone(kind, "sidebar", tour(kind), { out: OUT, keep: false, onFail: f.fail });
}
console.log(`[sidebar-phone] screenshots in ${OUT}`);
console.log(f.failed ? `[sidebar-phone] FAILED\n${f.list.join("\n")}` : "[sidebar-phone] PASS");
process.exit(f.failed ? 1 : 0);
