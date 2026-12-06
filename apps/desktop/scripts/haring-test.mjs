// Haring and Final Art!, end to end in the real app:
//  1. Haring is in the Agent Store; a conversation with him starts from there
//  2. he reacts first with an emoji; "show me the dashboard" posts Final Art's own suggested UI (its MCP App), inline
//  3. a button inside that view works: opening a feed item renders the item view
//  4. a plain question gets real numbers from Final Art's tools
//  5. "a clean table with just …": Final Art's content table, with only those columns; a row opens the item
//  6. a keyword question about papers' metadata: Final Art's OpenAlex results view (show_articles); a row opens the paper
//  7. one paper's metadata, asked by title: its OpenAlex view (show_article), not Hugging Face
//  8. your own agent may arrange your 1:1 with it: it opens ynet.co.il beside the chat and reads its headlines from the web
//   pnpm --filter @w4/desktop build && node scripts/haring-test.mjs
// Requires Synapse, the API, the crew (with FINAL_ART_API_KEY in .env) and Final Art on :4400.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNIN_STEPS } from "./harness-steps.mjs";
import { electronEnv } from "./electron-env.mjs";

const ROOT = join(import.meta.dirname, "..");
const HARNESS = join(ROOT, ".harness");
const OUT = process.env.W4_SCREENSHOT_DIR ?? join(HARNESS, "screenshots-haring");
const USER_DATA = join(HARNESS, "userdata-haring");
const ELECTRON = join(ROOT, "node_modules/.bin/electron");
const stamp = Date.now().toString(36);
const me = `haring.${stamp}@example.com`;

const onboarding = SIGNIN_STEPS.filter((s) => !s.startsWith("shot:")).map((s) => (s.startsWith("{EMAIL_SIGNIN") ? "click:Continue" : s));
const steps = [
  ...onboarding,
  "go:agent=haring",
  "wait:Your guide to Final Art",
  "sleep:1500",
  "shot:01-haring-details",
  "dialog-click:Start a conversation",
  "wait:I'm Haring",
  "sleep:1500",
  "permissions",
  "click:Follows along",
  "sleep:1000",
  "escape",
  // 2. The suggested UI.
  "type:Message everyone…=Show me the Final Art dashboard.",
  "key:Enter",
  "sent",
  // His first response is an emoji on the message, before the answer arrives.
  "wait-el:[aria-label$='See who reacted']",
  "reactions:Final Art dashboard",
  "shot:02a-reacted-first",
  // Haring puts his views inline, right in the conversation.
  "wait-el:[aria-label='Open in the side panel']",
  "gone-el:[data-typing]",
  "sleep:5000",
  "shot:02-dashboard",
  "app-js:return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  // 3. Buttons inside Final Art's own view: dashboard → the feed → one item.
  "app-js:const b = document.querySelector('button[data-tool=\"show_feed\"]'); if (b) b.click(); return b ? 'clicked show_feed' : 'no feed button'",
  "sleep:6000",
  "app-js:return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  "shot:03-feed-view",
  "app-js:const b = document.querySelector('[data-tool=\"show_item\"]'); if (b) b.click(); return b ? 'clicked show_item' : 'no item button'",
  "sleep:6000",
  "app-js:return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  "shot:04-item-view",
  // 4. A plain question, answered from Final Art's tools.
  "layout:chat",
  "type:Message everyone…=How many items are still pending classification, and how many papers have a GitHub repo? Two numbers, one line.",
  "key:Enter",
  "sent",
  "sleep:4000",
  "gone-el:[data-typing]",
  "sleep:3000",
  "shot:05-numbers",
  // 5. Only the content asked for: the content table (show_table).
  "type:Message everyone…=Show me a clean table with just the handler and the tweet text of the 5 latest tweets.",
  "key:Enter",
  "sent",
  "wait-count:[aria-label='Open in the side panel']=2",
  "gone-el:[data-typing]",
  "sleep:5000",
  "app-js@last|return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  "app-js@last|return [...document.querySelectorAll('thead th, [role=columnheader]')].map((t) => t.textContent.trim()).join(' | ') || 'no header'",
  "shot:06-content-table",
  "app-js@last|const b = document.querySelector('[data-tool=\"show_item\"]'); if (b) b.click(); return b ? 'clicked a row' : 'no row button'",
  "sleep:6000",
  "app-js@last|return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  "shot:07-row-opens-item",
  // 6. Papers' metadata for a keyword: OpenAlex's results view; a row opens that paper's metadata view.
  "layout:chat",
  "type:Message everyone…=Which are the 3 most-cited papers on state space models since 2023? For each: year, citations and the first author's h-index.",
  "key:Enter",
  "sent",
  "wait-count:[aria-label='Open in the side panel']=3",
  "gone-el:[data-typing]",
  "sleep:5000",
  "app-js@last|return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  "shot:08-openalex-articles",
  "app-js@last|const b = document.querySelector('[data-tool=\"show_article\"]'); if (b) b.click(); return b ? 'clicked a paper' : 'no paper button'",
  "sleep:6000",
  "app-js@last|return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  "shot:09-row-opens-paper",
  // 7. One paper's metadata by title: found in OpenAlex and shown as its paper view.
  "layout:chat",
  "type:Message everyone…=What's the metadata of the PointMamba paper?",
  "key:Enter",
  "sent",
  "wait-count:[aria-label='Open in the side panel']=4",
  "gone-el:[data-typing]",
  "sleep:5000",
  "app-js@last|return document.querySelector('.fa-root')?.dataset.view ?? 'no view'",
  "app-js@last|return document.querySelector('.fa-root h1, .fa-root h2')?.textContent.trim().slice(0, 80) ?? 'no title'",
  "shot:10-openalex-article",
  // 8. Started from the store, the conversation is yours and his alone: he may change its layout (2 editors: you and him).
  "room-layout:Haring",
  "layout:chat",
  "type:Message everyone…=Open ynet.co.il next to our chat, and tell me its top 3 headlines.",
  "key:Enter",
  "sent",
  "wait-layout:Haring=chat,website",
  "gone-el:[data-typing]",
  "sleep:4000",
  "shot:11-ynet-beside-chat",
  "state",
];

mkdirSync(HARNESS, { recursive: true });
rmSync(USER_DATA, { recursive: true, force: true });
const script = join(HARNESS, "haring.json");
writeFileSync(script, JSON.stringify(steps.map((s) => s.replaceAll("{ME}", me).replaceAll("{HANDLE}", `haring_${stamp.slice(-5)}`))));

let failed = false;
const views = [];
const lastViews = [];
await new Promise((resolve) => {
  const child = spawn(ELECTRON, ["."], { cwd: ROOT, env: { ...electronEnv(), W4_SCREENSHOT: OUT, W4_USER_DATA: USER_DATA, W4_HARNESS_SCRIPT: script }, stdio: ["ignore", "pipe", "pipe"] });
  const onData = (d) => {
    for (const line of d.toString().split("\n")) {
      if (/\[harness\]|\[renderer:error\]/.test(line)) console.log(line.slice(0, 300));
      // Judge each step by its result (after "→"), not by the words in the step itself.
      const result = line.includes("[harness]") ? (line.split(" → ")[1] ?? "") : "";
      if (/not found|timeout|no input|failed|no app frame|no view|no item button|no feed button|no paper button/i.test(result)) failed = true;
      // In your 1:1 with him, Haring may edit the layout from the start.
      if (/\[harness\] room-layout:Haring → /.test(line) && !/editors=2/.test(line)) failed = true;
      const view = line.match(/\[harness\] app-js:return document.*→ "(\w+)"/)?.[1];
      if (view) views.push(view);
      // The newest app's view, in the later steps (content table, then OpenAlex's views).
      const last = line.match(/\[harness\] app-js@last\|return document\.querySelector\('\.fa-root'\)\?\.dataset\.view.*→ "(\w+)"/)?.[1];
      if (last) lastViews.push(last);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("exit", (code) => {
    if (code !== 0) failed = true;
    resolve();
  });
});
console.log(`[haring] views seen in the app: ${views.join(" → ") || "(none)"}`);
if (views.join(",") !== "dashboard,feed,item") failed = true;
console.log(`[haring] later views: ${lastViews.join(" → ") || "(none)"}`);
if (lastViews.join(",") !== "table,item,articles,article,article") failed = true;
console.log(`[haring] screenshots in ${OUT}`);
console.log(failed ? "[haring] FAILED" : "[haring] PASS");
process.exit(failed ? 1 : 0);
