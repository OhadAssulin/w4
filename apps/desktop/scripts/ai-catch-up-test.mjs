#!/usr/bin/env node
// App AI's conversation summary and Catch me up, with two real apps (lib/duo.mjs) and a fake model whose
// context window is small (20k tokens), so a long conversation goes through map-reduce:
//  1. Ben sends 300 messages; Ava presses ⇧⌘S: the history is read (not the visible timeline), summarized in
//     parts and then as a whole; a new message offers Update, which sends only what's new and the last summary
//  2. Ava leaves; Ben sends 140 more, one mentioning her; she opens the conversation: "140 new messages ·
//     Catch me up"; the card puts "For you" first, and its citation opens the mention
//  3. App AI off: ⌘K has no Summarize
// Then it checks what reached the model.
//
//   pnpm --filter @w4/desktop build
//   node apps/desktop/scripts/ai-catch-up-test.mjs http://<lan ip>:8080
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { acceptRequest, duoArgs, runDuo, sendRequest, signUp } from "./lib/duo.mjs";
import { FAKE_TOKEN, startFakeLlm } from "./lib/fake-llm.mjs";

const args = duoArgs("ai-catch-up-test.mjs");
const { ava, ben } = args;
const OUT = join(import.meta.dirname, "../.harness/ai-catch-up");
const FILLER = "we should sort out the museum day details before the weekend, ".repeat(3).trim();
const ONE_MORE = "One more thing: lunch at the cafe";
const GATES = join(OUT, "gates");

const userText = (body) => {
  const last = (body.messages ?? body.input ?? []).filter((m) => m.role === "user").at(-1);
  return typeof last?.content === "string" ? last.content : (last?.content ?? []).map((p) => p.text ?? "").join("");
};
const llm = await startFakeLlm({ window: 20_000, delayMs: 5 });
llm.setTextReply(({ material, body }) => {
  const task = userText(body);
  const firstRef = /^\[(\d+)\]/m.exec(material)?.[1] ?? "1";
  if (task.includes("This is part ")) return `- Notes: the museum day is being planned [${firstRef}].`;
  if (task.includes("notes on consecutive parts")) return "**Decisions**\n- Plan the museum day together [1].";
  if (task.includes("Here's your earlier summary")) return `Updated: lunch at the cafe was added [${/^\[(\d+)\].*One more thing/m.exec(material)?.[1] ?? "1"}].`;
  if (task.includes("I missed")) {
    const mention = /^\[(\d+)\][^\n]*mentions you/m.exec(material)?.[1] ?? "1";
    return `**For you**\n- Ben asked you to bring the tickets on Friday [${mention}].\n\n**The rest**\n- Tickets and train times are still open.`;
  }
  return "Summary.";
});
rmSync(OUT, { recursive: true, force: true });
mkdirSync(GATES, { recursive: true });
const settings = join(OUT, "claude-settings.json");
writeFileSync(settings, JSON.stringify({ env: { ANTHROPIC_BASE_URL: llm.url, ANTHROPIC_AUTH_TOKEN: FAKE_TOKEN } }));
Object.assign(process.env, { W4_AI_SETTINGS: settings, W4_AI_BASE_URL: llm.url, W4_GATES: GATES });

const composer = (to) => `Message ${to.name}…`;

const benSteps = [
  ...signUp(ben),
  ...acceptRequest(),
  "click:Message",
  `send-many:300|Planning note {n}: ${FILLER}`,
  "sent",
  "gate-open:ben-300",
  "gate-wait:ava-away",
  "send-many:139|Catch-up note {n}: the tickets and the train times are still open",
  `send-mention:${ava.name}|can you bring the tickets on Friday?`,
  "sent",
  "gate-open:ben-140",
  "gate-wait:ava-done",
  "state",
];

const avaSteps = [
  ...signUp(ava),
  "go:settings=ai",
  "click:App AI",
  "wait:✓ Works",
  "click:Got it",
  ...sendRequest(ben),
  `room:${ben.name}`,
  "join-invites",
  `room:${ben.name}`,
  "gate-wait:ben-300",
  "wait:Planning note 300",
  "mark-read",
  // 1. ⇧⌘S: the whole conversation, in parts.
  "chord:KeyS+shift+meta",
  "wait-el:[data-ai-card]",
  "ai-done",
  "wait:Summary · 300 messages",
  "wait:Plan the museum day together",
  "shot:ava-1-summary",
  // A new message: Update.
  `type:${composer(ben)}=${ONE_MORE}`,
  "key:Enter",
  "sent",
  "click-in:[data-ai-card]|Update",
  "ai-done",
  "wait:Updated: lunch at the cafe",
  "shot:ava-2-updated",
  "click-in:[data-ai-card]|Close",
  "mark-read",
  // 2. Away while Ben sends 140; back: the chip.
  "go:settings=ai",
  "gate-open:ava-away",
  "gate-wait:ben-140",
  `room:${ben.name}`,
  "wait-el:[data-catch-up]",
  "wait:140 new messages",
  "shot:ava-3-chip",
  "click:Catch me up",
  "wait-el:[data-ai-card]",
  "ai-done",
  "wait:For you",
  "ai-ref:first",
  "shot:ava-4-catch-up",
  "click-in:[data-ai-card]|Close",
  "gone-el:[data-catch-up]",
  // 3. Off: nothing in ⌘K.
  "go:settings=ai",
  "click:App AI",
  `room:${ben.name}`,
  "palette:Summarize",
  "sleep:400",
  "gone:Summarize this conversation",
  "escape",
  "gate-open:ava-done",
  "sleep:2000",
  "state",
];

function checkRequests() {
  const failures = [];
  const expect = (what, ok) => {
    console.log(`${ok ? "✓" : "✗"} ${what}`);
    if (!ok) failures.push(what);
  };
  const posts = llm.log.filter((r) => r.method === "POST");
  const parts = posts.filter((p) => p.user.includes("This is part "));
  const reduce = posts.find((p) => p.user.includes("notes on consecutive parts"));
  const update = posts.find((p) => p.user.includes("Here's your earlier summary"));
  const catchUp = posts.find((p) => p.user.includes("I missed"));
  expect(`300 messages went through map-reduce (${parts.length} parts, then one summary)`, parts.length >= 2 && Boolean(reduce));
  expect("the parts covered the first and the last message", parts.some((p) => p.user.includes("Planning note 1:")) && parts.some((p) => p.user.includes("Planning note 300:")));
  expect("Update sent the last summary and only the new message", Boolean(update?.user.includes(ONE_MORE)) && !update?.user.includes("Planning note 299"));
  const lines = catchUp?.user.split("\n") ?? [];
  const readAt = lines.indexOf("— Already read (for context) —");
  const newAt = lines.indexOf("— New since you last read —");
  const readLines = lines.slice(readAt + 1, newAt).filter((l) => /^\[\d+\]/.test(l)).length;
  const newLines = lines.slice(newAt + 1).filter((l) => /^\[\d+\]/.test(l)).length;
  expect(`Catch me up: 20 read for context (${readLines}) and the 140 new (${newLines})`, readAt >= 0 && newAt > readAt && readLines === 20 && newLines === 140);
  expect("the mention is marked for her", lines.some((l) => l.includes("(mentions you)") && l.includes("bring the tickets")));
  llm.close();
  return failures;
}

await runDuo({ out: OUT, args, benSteps, avaSteps, success: "APP AI CATCH-UP WORKED.", after: checkRequests });
