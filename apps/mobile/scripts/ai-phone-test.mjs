#!/usr/bin/env node
// App AI's settings on a phone (the real iPhone app in the Simulator, or the real Android app on the
// emulator), against a fake model server the harness host serves under /llm:
//  1. App AI is off: only its switch shows
//  2. on: a phone has no device setup, only API keys; nothing runs until a key works
//  3. a rejected OpenAI key isn't saved; a good one is, and GPT-6.2 Sol is picked; the privacy note shows once
//  4. an Anthropic key too (sent with the header Anthropic needs from a web view): Claude Sonnet newest
//  5. the model picker, a feature switched off
//  6. long-press a message → Summarize: the card as a bottom sheet, streamed from OpenAI's /v1/responses
//  7. App AI off: everything below the switch goes
// Besides model lists, only that message may reach the server.
//   node apps/mobile/scripts/ai-phone-test.mjs [iphone|android]
// Needs the stack, the API, EMAIL_SIGNIN=direct and a booted Simulator / emulator (W4_IOS_SIM picks the simulator).
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../desktop/scripts/lib/duo.mjs";

const ANDROID = process.argv[2] === "android";
const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ANDROID ? ".harness/ai-android" : ".harness/ai-iphone");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const s = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `avai_${s}`, email: `ava.ai${ANDROID ? "a" : "i"}.${s}@example.com` };
const steps = [
  ...signUp(me),
  // 1. Off.
  "go:settings=ai",
  "wait:Summaries, translation and writing help",
  "gone:Where requests go",
  "sleep:500",
  "shot:ai1-off",
  // 2. On: keys only.
  "click:App AI",
  "wait:Where requests go",
  "gone:This Mac's setup",
  "wait:Pick a model once the connection works.",
  // 3. OpenAI.
  "click:GPT · OpenAI",
  "type:OpenAI API key=sk-bad-0000",
  "click:Save & test",
  "wait:OpenAI rejected the key.",
  "type:OpenAI API key=sk-good-1234",
  "click:Save & test",
  "wait:•••• 1234",
  "wait:Using GPT-6.2 Sol.",
  "wait:Text you choose is sent to OpenAI",
  "sleep:500",
  "shot:ai2-openai",
  "click:Got it",
  "gone:Text you choose is sent to",
  // 4. Anthropic.
  "click:Claude · Anthropic",
  "type:Anthropic API key=sk-ant-good-9876",
  "click:Save & test",
  "wait:•••• 9876",
  "wait:Using Claude Sonnet 5.5.",
  // 5. The picker, a feature, off.
  "click:GPT",
  "wait:Using GPT-6.2 Sol.",
  "click:Astra",
  "wait:Using GPT-6 Astra.",
  "click:Translate",
  "wait-el:[aria-label='Translate'][aria-checked='false']",
  "sleep:500",
  "shot:ai3-picker",
  // 6. Long-press Noa's greeting → Summarize: the card is a bottom sheet (GPT-6 Astra: OpenAI's /v1/responses).
  "room:Noa",
  "wait:Hi, I'm Noa",
  "msg-press:Hi, I'm Noa",
  "wait-el:[role='menu']",
  "sleep:400",
  "shot:ai4-long-press",
  "click-in:[role='menu']|Summarize",
  "wait-el:[data-ai-card]",
  "ai-done",
  "wait:Summary · this message",
  "sleep:500",
  "shot:ai5-summary-sheet",
  "click-in:[data-ai-card]|Close",
  "gone-el:[data-ai-card]",
  "go:settings=ai",
  "click:App AI",
  "gone:Where requests go",
  "wait:Your API key is saved. Turn on App AI to use it.",
  "sleep:500",
  "shot:ai6-off-again",
];
const file = join(OUT, "steps.json");
writeFileSync(file, JSON.stringify(steps));

const logFile = join(OUT, "llm-log.json");
const harness = join(import.meta.dirname, ANDROID ? "android-harness.mjs" : "ios-harness.mjs");
const env = { ...process.env, [ANDROID ? "W4_ANDROID_OUT" : "W4_IOS_OUT"]: OUT, W4_FAKE_LLM_LOG: logFile };
const code = await new Promise((resolve) => spawn(process.execPath, [harness, file], { env, stdio: "inherit" }).on("exit", resolve));

const failures = code === 0 ? [] : ["the harness reported failed steps"];
const check = (ok, what) => {
  console.log(`[ai] ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failures.push(what);
};
let log = [];
try {
  log = JSON.parse(readFileSync(logFile, "utf8"));
} catch {
  check(false, "the fake model's log was written");
}
const posts = log.filter((r) => r.method === "POST");
check(posts.length === 1 && posts[0].path === "/v1/responses" && posts[0].model === "gpt-6-astra", `one summary through OpenAI's /v1/responses (${log.map((r) => `${r.method} ${r.path}`).join(", ")})`);
check(posts[0]?.user.includes("Noa"), "it sent the long-pressed message");
check(log.some((r) => r.auth === "bearer"), "the OpenAI key went as a bearer token");
check(log.some((r) => r.auth === "x-api-key" && r.browser), "the Anthropic key went with the web view's browser header");
const where = ANDROID ? "ANDROID PHONE" : "IPHONE";
console.log(failures.length ? `APP AI ON THE ${where} FAILED:\n${failures.join("\n")}` : `APP AI SETTINGS WORK ON THE ${where}. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
