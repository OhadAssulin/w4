// Apps inline or in the side panel (as tabs), and the face you chose for an agent, in the real app:
//  1. you pick "Another look" for Haring; his conversation wears it (not the generic icon)
//  2. asked for two views, Haring puts both inline in the conversation (his pick)
//  3. "Open in the side panel" moves each one there, as two tabs (and out of the chat)
//  4. tabs keep their place: a click inside tab 1 survives a visit to tab 2
//  5. "Show in the conversation" (in the panel's menu) brings one back inline (and out of the panel)
//  6. the tab bar has the tabs and one menu button, no row of buttons; with a single app
//     there's no tab bar at all, just the menu button at the app's top right
//  7. a menu closes when the cursor goes ~1 cm away, or on a press outside it (on an app too)
//   pnpm --filter @w4/desktop build && node scripts/app-tabs-test.mjs
// Requires Synapse, the API, the crew (with FINAL_ART_API_KEY in .env) and Final Art on :4400.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-app-tabs");
const USER_DATA = join(HARNESS, "userdata-app-tabs");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `apptabs.${stamp}@example.com`;

const INLINE = "[aria-label='Open in the side panel']";
const TAB = "[role='tablist'] [role='tab']";
const VIEW = "return document.querySelector('.fa-root')?.dataset.view ?? 'no view'";

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  // 1. Your picture for Haring.
  "go:agent=haring",
  "wait:Your guide to Final Art",
  "click:Show Another look",
  // (The store's persona form: the picture is chosen for when you add him.)
  "wait-el:[aria-label='Show Another look'][aria-pressed='true']",
  "dialog-click:Start a conversation",
  "wait:I'm Haring",
  "sleep:1500",
  "permissions",
  "click:Follows along",
  "sleep:1000",
  "escape",
  "wait-el:[aria-label$=': members and details'] img",
  "shot:01-your-picture-for-haring",
  // 2. Two views, both inline.
  "type:Message everyone…=Show me the latest tweets in the Final Art feed.",
  "key:Enter",
  "sent",
  `wait-count:${INLINE}=1`,
  "gone-el:[data-typing]",
  "sleep:2500",
  "type:Message everyone…=And now the latest Hugging Face papers, please.",
  "key:Enter",
  "sent",
  `wait-count:${INLINE}=2`,
  "gone-el:[data-typing]",
  "sleep:4000",
  "shot:02-two-inline",
  // 3. Both to the side panel: two tabs, none left inline.
  "click:Open in the side panel",
  `wait-count:${INLINE}=1`,
  "click:Open in the side panel",
  `wait-count:${INLINE}=0`,
  `wait-count:${TAB}=2`,
  "sleep:4000",
  "shot:03-two-tabs",
  // The bar: the tabs, then one menu button (what used to be a row of buttons is in it).
  "wait-count:[data-app-bar] > button=1",
  "click-el:[data-app-menu='bar']",
  "wait-el:[role='menu']",
  "sleep:400",
  "shot:03b-panel-menu",
  // Any menu closes when the cursor goes ~1 cm away (here, out over the app)...
  "mouse:1300,250",
  "mouse:900,600",
  "gone-el:[role='menu']",
  // ...or on a press outside it, on the app too (its frame doesn't take the mouse while a menu is open).
  "click-el:[data-app-menu='bar']",
  "wait-el:[role='menu']",
  "press:900,600",
  "gone-el:[role='menu']",
  // 4. Tab 1: open an item; tab 2; back to tab 1, still on the item.
  "click-el:[role='tablist'] > div:first-child [role='tab']",
  "wait-el:[role='tablist'] > div:first-child [role='tab'][aria-selected='true']",
  "sleep:1500",
  "app-js:const b = document.querySelector('[data-tool=\"show_item\"]'); if (b) b.click(); return b ? 'clicked show_item' : 'no item button'",
  "sleep:6000",
  `app-js:${VIEW}`,
  "click-el:[role='tablist'] > div:nth-child(2) [role='tab']",
  "sleep:1500",
  `app-js:${VIEW}`,
  "click-el:[role='tablist'] > div:first-child [role='tab']",
  "sleep:1500",
  `app-js:${VIEW}`,
  "shot:04-tab-kept-its-place",
  // 5. Back into the conversation, from the panel's menu.
  "click-el:[data-app-menu='bar']",
  "click-in:[role='menu']|Show in the conversation",
  `wait-count:${INLINE}=1`,
  `wait-count:${TAB}=0`,
  // 6. One app left: no tab bar, just its menu at the top right.
  "gone-el:[data-app-bar]",
  "wait-el:[data-app-menu='floating']",
  "sleep:4000",
  "shot:05-one-back-inline",
  "click-el:[data-app-menu='floating']",
  "wait-el:[role='menu']",
  "sleep:400",
  "shot:06-single-app-menu",
  "escape",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "app-tabs.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `tabs_${stamp.slice(-5)}`))));

let failed = false;
const views = [];
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      // Judge each step by its result (after "→"), not by the words in the step itself.
      const result = line.includes("[harness]") ? (line.split(" → ")[1] ?? "") : "";
      if (/not found|timeout|no input|still there|failed|no app frame|no view|no item button/i.test(result)) failed = true;
      // A press over the app while a menu is open lands on the page, not in the app's frame.
      if (/\[harness\] press:/.test(line) && /pressed IFRAME/.test(line)) failed = true;
      const view = line.match(/\[harness\] app-js:return document.*→ "(\w+)"/)?.[1];
      if (view) views.push(view);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
// Tab 1 on the item, tab 2 on its feed, tab 1 still on the item.
console.log(`[app-tabs] views: ${views.join(" → ") || "(none)"}`);
if (views.join(",") !== "item,feed,item") failed = true;
console.log(`[app-tabs] screenshots in ${OUT}`);
console.log(failed ? "[app-tabs] FAILED" : "[app-tabs] PASS");
process.exit(failed ? 1 : 0);
