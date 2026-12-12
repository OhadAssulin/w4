#!/usr/bin/env node
// A link in an agent's app or in a message opens like a new window: in a popup over
// W4 first (main/oldweb/popups.ts), in the real app. Noa makes a shortlist app; it
// links to a local test page (w4.openLink, as apps do):
//  1. a popup over the app, with the page in it (you're still in the app: no tab)
//  2. Close: back in the app
//  3. again, then "Open as a tab": the page is a tab
//  4. the same page linked in a message: a popup over the conversation; Close, back there
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/link-popup-test.mjs
// Requires Synapse, the API and the crew (Noa makes the app).
import { createServer } from "node:http";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { runSolo } from "./lib/solo.mjs";

const OUT = join(import.meta.dirname, "../.harness/link-popup");
const s = Date.now().toString(36).slice(-5);
const MENU = "[role='menu']";
const POPUP = "[data-web-popup]";

const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><title>Guitar page</title><body style="font:16px -apple-system,system-ui;padding:40px"><h1>Guitar page</h1><p>A store's page, linked from an app.</p>`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const LINK = `http://127.0.0.1:${server.address().port}/guitar`;
const openLink = `app-js:w4.openLink(${JSON.stringify(LINK)}); return 'asked'`;
const IN_MESSAGE = ".prose-msg a[href$='/guitar']";

/** [step, check of its result] (a check: the result must match). */
const steps = [
  ...signUp({ name: "Ava Stone", handle: `alp_${s}`, email: `ava.linkpopup.${s}@example.com` }).map((x) => [x]),
  ["room:Noa"],
  ["type:Message Noa…=Find me 3 electric guitars under $800 for blues. Put them in a shortlist app."],
  ["key:Enter"],
  ["sent"],
  ["wait:Open app"],
  ["gone-el:[data-typing]"],
  ["context:Open app"],
  [`click-in:${MENU}|Add to sidebar`],
  ["wait-el:[data-zone='recent'] [data-app]"],
  ["click-el:[data-app] > button"],
  ["wait-el:[data-app-tab] iframe"],
  ["sleep:2500"],
  // 1. The app's link: a popup over the app, not a tab.
  [openLink, /^"asked"$/],
  [`wait-el:${POPUP}@20`],
  ["wait-el:[role='dialog'][aria-label='Guitar page']"],
  ["sleep:1200"],
  ["view", /"type":"app"/],
  ["popup-js:return document.title", /^Guitar page$/],
  ["shot:1-app-link-in-a-popup", /^ok/],
  // 2. Close: back in the app.
  [`click-in:${POPUP}|Close`],
  [`gone-el:${POPUP}`],
  ["view", /"type":"app"/],
  // 3. Again; as a tab.
  [openLink, /^"asked"$/],
  ["wait-el:[role='dialog'][aria-label='Guitar page']"],
  ["sleep:800"],
  [`click-in:${POPUP}|Open as a tab`],
  [`gone-el:${POPUP}`],
  ["wait-view:oldweb"],
  ["sleep:800"],
  ["web-js:return document.title", /^Guitar page$/],
  ["shot:2-as-a-tab", /^ok/],
  // 4. A link in a message: a popup over the conversation.
  ["room:Noa"],
  ["wait-view:room"],
  [`type:Message Noa…=Here's [the store page](${LINK}).`],
  ["key:Enter"],
  ["sent"],
  [`wait-el:${IN_MESSAGE}`],
  [`click-el:${IN_MESSAGE}`],
  ["wait-el:[role='dialog'][aria-label='Guitar page']"],
  ["sleep:1200"],
  ["view", /"type":"room"/],
  ["popup-js:return document.title", /^Guitar page$/],
  ["shot:3-message-link-in-a-popup", /^ok/],
  [`click-in:${POPUP}|Close`],
  [`gone-el:${POPUP}`],
  ["view", /"type":"room"/],
  ["state"],
];

rmSync(OUT, { recursive: true, force: true });
const { failed, lines } = await runSolo({ name: "link-popup", steps: steps.map(([x]) => x), out: OUT, userData: join(OUT, "userdata"), tag: "[link-popup]" });
server.close();
// Steps report in order: match each result to its step's check.
const results = lines.map((l) => /\[harness\] (.+?) → (.*) \(\d+ ms\)$/.exec(l)).filter(Boolean);
const failures = [];
let at = 0;
for (const [step, check] of steps) {
  const i = results.findIndex((m, j) => j >= at && m[1] === step);
  if (i < 0) {
    failures.push(`${step} → never ran`);
    break;
  }
  at = i + 1;
  if (check && !check.test(results[i][2])) failures.push(`${step} → ${results[i][2]} (wanted ${check})`);
}
if (failed) failures.push("a step failed (see above)");
console.log(failures.length ? `[link-popup] FAILED:\n${failures.join("\n")}` : `[link-popup] PASS. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
