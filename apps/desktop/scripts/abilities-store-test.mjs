#!/usr/bin/env node
// An agent's abilities in the Agent Store (docs/plan/at-menu/3-abilities.md), in the real app:
//  1. Noa's page lists its abilities; "See all … abilities" opens the popup: all free and on.
//  2. Switching "check" off takes it out of your @ menu (in your conversation with Noa).
//  3. An agent with a paid ability (published here as a test listing, removed after):
//     add it from the popup, switch the paid one on, accept its price, and it's on.
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/abilities-store-test.mjs
// Needs the stack, the API (EMAIL_SIGNIN=direct) and the crew (Noa) running.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { runSolo } from "./lib/solo.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/abilities-store");
const API = process.env.W4_API_URL ?? "http://localhost:8787";
const HS = process.env.HOMESERVER_URL ?? "http://localhost:8008";
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.abilities.${stamp}@example.com` };
const atlas = `atlas-${stamp}`;

async function http(base, method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** A developer who publishes the test listing. */
async function developer() {
  const signIn = await http(API, "POST", "/auth/email/direct", null, { email: `atlas.dev.${stamp}@example.com` });
  if (signIn.status !== 200) throw new Error(`developer sign-in: ${signIn.status}`);
  const login = await http(HS, "POST", "/_matrix/client/v3/login", null, { type: "org.matrix.login.jwt", token: signIn.body.matrixLoginToken });
  return login.body.access_token;
}

const dev = await developer();
const listing = await http(API, "POST", "/developer/agents", dev, {
  id: atlas,
  name: "Atlas",
  tagline: "Plans trips, day by day",
  publisher: { name: "Harness" },
  runtime: { type: "sdk" },
  abilities: [
    { name: "plan", description: "Plan a trip day by day", hint: "where, when" },
    { name: "deep", description: "Deep research, with sources", pricing: { type: "usage", amount: 50, unit: "use" } },
  ],
});
if (listing.status !== 201) throw new Error(`publishing the test listing: ${listing.status} ${JSON.stringify(listing.body)}`);

rmSync(OUT, { recursive: true, force: true });
const steps = [
  ...signUp(me),
  // 1. Noa's abilities, in the popup.
  "go:agent=noa",
  "wait-el:[data-open-abilities]",
  "shot:1-noa-page",
  "click-el:[data-open-abilities]",
  "wait-el:[data-ability='shortlist']",
  "wait:All free.",
  "wait-count:[role='dialog'] [role='switch'][aria-checked='true']=4",
  "shot:2-noa-abilities",
  // 2. "check" off: gone from the @ menu.
  "click-el:[aria-label='Use @Noa:check']",
  "wait-count:[role='dialog'] [role='switch'][aria-checked='true']=3",
  "shot:3-check-off",
  "escape",
  "gone-el:[data-abilities-list]",
  "room:Noa",
  "type:Message Noa…=@noa:",
  "wait-el:[data-at='ability']",
  "wait-count:[data-at='ability']=3",
  "shot:4-menu-without-check",
  "key:Escape",
  "type:Message Noa…=",
  // 3. A paid ability: add the agent, accept the price.
  `go:agent=${atlas}`,
  "click-el:[data-open-abilities]",
  "wait:1 free, 1 paid.",
  "wait-el:[data-ability='deep'] [data-ability-price]",
  "shot:5-atlas-abilities",
  "dialog-click:Add Atlas",
  "gone-el:[data-abilities-not-added]",
  "click-el:[aria-label='Use @Atlas:deep']",
  "wait-el:[data-ability-confirm='deep']",
  "shot:6-accept-price",
  "dialog-click:Turn on for $0.50 per use",
  "gone-el:[data-ability-confirm]",
  "wait-count:[role='dialog'] [role='switch'][aria-checked='true']=2",
  "shot:7-deep-on",
  "state",
];

const { failed } = await runSolo({ name: "abilities-store", steps, out: OUT, userData: join(OUT, "userdata"), tag: "ava" });
await http(API, "DELETE", `/developer/agents/${atlas}`, dev).catch(() => undefined);
console.log(failed ? "FAILED: see the steps above" : `THE ABILITIES POPUP WORKED. Screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
