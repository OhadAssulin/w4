#!/usr/bin/env node
// App AI's card and Summarize selection, with two real apps (lib/duo.mjs) and a fake model server
// (lib/fake-llm.mjs) that Ava's App AI uses (Ben's stays off):
//  1. Ava selects words in one of Ben's messages, right-clicks: Summarize next to Copy; the card streams
//  2. she selects across three messages: the summary keeps who wrote what and cites them; a citation opens
//     its message; a follow-up question; Send to chat puts it in her composer, and Ben sees "AI summary · …"
//  3. a selection on a website: Summarize in the page's right-click menu
//  4. App AI off: the card closes, and a selection's menu has no Summarize
// Then it checks what reached the model: only the selections, never the rest of the conversation.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/ai-summaries-test.mjs http://<lan ip>:8080
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";
import { FAKE_TOKEN, startFakeLlm } from "./lib/fake-llm.mjs";

const args = duoArgs("ai-summaries-test.mjs");
const { ava, ben } = args;
const OUT = join(import.meta.dirname, "../.harness/ai-summaries");
const M1 = "Let's meet at the museum on Friday at 10";
const M2 = "I'll book tickets for everyone tonight";
const M3 = "Bring a jacket, it gets cold in the evening";
const SECRET = "This line is never selected";
const QUESTION = "What should I bring?";
const PAGE = "The Uffizi Gallery holds Botticelli's Birth of Venus and is busiest on weekend mornings.";

// The fake model: a transcript (lines with refs) gets a cited summary; plain text a short one.
const llm = await startFakeLlm();
llm.setTextReply(({ material, body }) => {
  const question = body.messages?.filter((m) => m.role === "user").length > 1;
  if (question) return "A jacket, since it gets cold in the evening [3].";
  const refs = material.match(/^\[\d+\]/gm) ?? [];
  if (refs.length > 1) return `**Plan:** the museum on Friday at 10 [1]. Tickets are being booked [2], and bring a jacket [3].`;
  return `In short: ${material.slice(0, 40)}.`;
});
mkdirSync(OUT, { recursive: true });
const settings = join(OUT, "claude-settings.json");
writeFileSync(settings, JSON.stringify({ env: { ANTHROPIC_BASE_URL: llm.url, ANTHROPIC_AUTH_TOKEN: FAKE_TOKEN } }));
process.env.W4_AI_SETTINGS = settings;
process.env.W4_AI_BASE_URL = llm.url;

const site = createServer((_q, res) => res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Uffizi guide</title><h1>Uffizi</h1><p id="p">${PAGE}</p>`));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const SITE = `http://127.0.0.1:${site.address().port}/guide`;

const composer = (to) => `Message ${to.name}…`;
const send = (to, text) => [`type:${composer(to)}=${text}`, "key:Enter", "sent"];

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "click:Message",
  ...send(ava, SECRET),
  ...send(ava, M1),
  ...send(ava, M2),
  ...send(ava, M3),
  // Ava's summary arrives marked as AI (Ben's App AI is off: the line describes her message).
  "wait:AI summary · Claude Sonnet 5.5",
  "wait:Plan:",
  "sleep:800",
  "shot:ben-1-ai-summary",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  "go:settings=ai",
  "click:App AI",
  "wait:✓ Works",
  ...sendRequest(ben),
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  `wait:${M3}`,
  // 1. Inside one message.
  `select-text:${M1}|museum on Friday`,
  `msg-context:${M1}`,
  "wait-el:[role='menu']",
  "shot:ava-1-menu",
  "click-in:[role='menu']|Summarize",
  "wait-el:[data-ai-card]",
  "ai-done",
  "wait:Summary · the selection",
  "wait:Sent to ",
  "shot:ava-2-card",
  "click-in:[data-ai-card]|Close",
  "gone-el:[data-ai-card]",
  // 2. Across three messages: citations, a follow-up, Send to chat.
  `select-across:${M1}|${M3}`,
  `msg-context:${M2}`,
  "click-in:[role='menu']|Summarize",
  "ai-done",
  "wait:Summary · 3 messages",
  "ai-ref:1",
  `type:Ask about this=${QUESTION}`,
  "key:Enter",
  "ai-done",
  "wait:A jacket, since",
  "shot:ava-3-follow-up",
  "click:Send to chat",
  "gone-el:[data-ai-card]",
  `wait-value:${composer(ben)}=**Plan:** the museum on Friday at 10. Tickets are being booked, and bring a jacket.`,
  "key:Enter",
  "sent",
  "wait:AI summary · Claude Sonnet 5.5",
  // 3. A website selection.
  `open-url:${SITE}`,
  "sleep:1500",
  "web-js:const r = document.createRange(); r.selectNodeContents(document.getElementById('p')); getSelection().removeAllRanges(); getSelection().addRange(r); return String(getSelection())",
  "web-menu-sel:Summarize “",
  "wait-el:[data-ai-card]",
  "ai-done",
  "wait:a selection on 127.0.0.1",
  "shot:ava-4-website",
  // 4. Off: the card closes, no Summarize.
  "go:settings=ai",
  "click:App AI",
  "gone-el:[data-ai-card]",
  `room:${ben.name}`,
  `select-text:${M2}|book tickets`,
  `msg-context:${M2}`,
  "wait-el:[role='menu']",
  "gone:Summarize",
  "key:Escape",
  "sleep:6000",
  "state",
];

/** What reached the model: the selections only. */
function checkRequests() {
  const failures = [];
  const posts = llm.log.filter((r) => r.method === "POST");
  const expect = (what, ok) => {
    console.log(`${ok ? "✓" : "✗"} ${what}`);
    if (!ok) failures.push(what);
  };
  expect(`four requests reached the model (${posts.length})`, posts.length === 4);
  expect("1: only the words selected", posts[0]?.user.includes("museum on Friday") && !posts[0]?.user.includes(M2));
  expect("2: the three messages, with who wrote them and refs", [M1, M2, M3, `${ben.name}:`, "[1]", "[3]"].every((s) => posts[1]?.user.includes(s)));
  expect("2: never the message no one selected", posts.every((p) => !p.user.includes(SECRET)));
  expect("the follow-up sent the question", posts[2]?.user === QUESTION);
  expect("3: the page's selection, title and address", posts[3]?.user.includes(PAGE) && posts[3]?.user.includes("Uffizi guide") && posts[3]?.user.includes(SITE));
  llm.close();
  site.close();
  return failures;
}

await runDuo({ out: OUT, args, benSteps, avaSteps, success: "APP AI SUMMARIES WORKED.", after: checkRequests });
