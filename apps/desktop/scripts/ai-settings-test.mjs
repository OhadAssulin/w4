#!/usr/bin/env node
// App AI's settings end to end, in the real app, against a fake model server (scripts/lib/fake-llm.mjs) and a
// fixture of Claude Code's settings (W4_AI_SETTINGS) that points at it:
//   1. App AI is off: only its switch shows
//   2. turn it on: this Mac's setup is found, tested ("✓ Works"), Claude Sonnet newest is picked, the privacy note shows once
//   3. the model picker: GPT → Sol 6.2, Astra; Claude → Haiku; Sonnet pinned to 5
//   4. your language and "Also read"; a feature switched off
//   5. API keys: a rejected key isn't saved; OpenAI and Anthropic keys are; Sonnet 5 isn't served there, so it says so
//   6. back to this Mac's setup, then App AI off: everything below the switch goes
//   7. relaunch: the choices are kept, and the key is encrypted on disk
// Only model lists may reach the server: no text is sent anywhere in this test.
//
//   pnpm --filter @w4/desktop build && node apps/desktop/scripts/ai-settings-test.mjs
import { readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./lib/duo.mjs";
import { runSolo } from "./lib/solo.mjs";
import { FAKE_TOKEN, startFakeLlm } from "./lib/fake-llm.mjs";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, ".harness/ai-settings");
const stamp = Date.now().toString(36).slice(-5);
const me = { name: "Ava Stone", handle: `ava_${stamp}`, email: `ava.ai.${stamp}@example.com` };

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const llm = await startFakeLlm();
const host = new URL(llm.url).host;
const settings = join(OUT, "claude-settings.json");
writeFileSync(settings, JSON.stringify({
  env: {
    ANTHROPIC_BASE_URL: `${llm.url}/`,
    ANTHROPIC_BEDROCK_BASE_URL: `${llm.url}/bedrock`,
    CLAUDE_CODE_USE_BEDROCK: "1",
    CLAUDE_CODE_SKIP_BEDROCK_AUTH: "1",
    ANTHROPIC_AUTH_TOKEN: FAKE_TOKEN,
  },
}));
const env = { W4_AI_SETTINGS: settings, W4_AI_BASE_URL: llm.url };
const userData = join(OUT, "userdata");

const first = [
  ...signUp(me),
  // 1. Off: only the switch.
  "go:settings=ai",
  "wait:Summaries, translation and writing help",
  "gone:Where requests go",
  "shot:1-off",
  // 2. On: found, tested, a model picked, the privacy note.
  "click:App AI",
  "wait:✓ Works",
  `wait:Claude Code's LiteLLM proxy · ${host}`,
  "wait:Bedrock behind it · 7 models",
  "wait:Using Claude Sonnet 5.5.",
  `wait:Text you choose is sent to ${host}`,
  "shot:2-on",
  "click:Got it",
  "gone:Text you choose is sent to",
  // 3. The model picker.
  "click:GPT",
  "wait:Using GPT-6.2 Sol.",
  "click:Astra",
  "wait:Using GPT-6 Astra.",
  "click:Claude",
  "wait:Using Claude Sonnet 5.5.",
  "click:Haiku",
  "wait:Using Claude Haiku 5.5.",
  "click:Sonnet",
  "click:Always use the newest",
  "select:Model version=5",
  "wait:Using Claude Sonnet 5.",
  "shot:3-model",
  // 4. Language and features.
  "select:Your language=Hebrew",
  "select:Add a language you read=English",
  "wait-el:[aria-label='Remove English']",
  "click:Translate",
  "wait-el:[aria-label='Translate'][aria-checked='false']",
  // 5. API keys.
  "click:API key",
  "click:GPT · OpenAI",
  "type:OpenAI API key=sk-bad-0000",
  "click:Save & test",
  "wait:OpenAI rejected the key.",
  "type:OpenAI API key=sk-good-1234",
  "click:Save & test",
  "wait:•••• 1234",
  "click:Claude · Anthropic",
  "type:Anthropic API key=sk-ant-good-9876",
  "click:Save & test",
  "wait:•••• 9876",
  "wait:Sonnet 5 isn't available any more. Using 5.5.",
  "shot:4-keys",
  "click:Remove the Anthropic key",
  "gone:•••• 9876",
  "wait:Using GPT-6.2 Sol.",
  // 6. Back to this Mac's setup, then off.
  "click:This Mac's setup",
  "wait:Using Claude Sonnet 5.",
  "click:App AI",
  "gone:Where requests go",
  "shot:5-off-again",
];

// 7. The same device again: kept.
const second = [
  "ready",
  "go:settings=ai",
  "wait:Summaries, translation and writing help",
  "gone:Where requests go",
  "click:App AI",
  "wait:Using Claude Sonnet 5.",
  "wait-el:[aria-label='Translate'][aria-checked='false']",
  "wait-el:[aria-label='Remove English']",
  "click:API key",
  "click:GPT · OpenAI",
  "wait:•••• 1234",
  "shot:6-relaunched",
];

const failures = [];
const expect = (what, ok) => {
  console.log(`${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failures.push(what);
};

const a = await runSolo({ name: "ai-settings-1", steps: first, out: OUT, userData, tag: "[ai-settings]", env });
expect("the settings run passed", !a.failed);
const b = await runSolo({ name: "ai-settings-2", steps: second, out: OUT, userData, tag: "[ai-settings 2]", env });
expect("after a relaunch, the choices and the key are kept", !b.failed);

const posts = llm.log.filter((r) => r.method !== "GET");
expect("no text was sent to the model server (only model lists)", posts.length === 0);
expect("this Mac's setup was tested with its token", llm.log.some((r) => r.path === "/v1/model/info"));
const stored = readFileSync(join(userData, "ai.bin"));
expect("the key is encrypted on disk", stored.length > 0 && !stored.includes("sk-good-1234") && !stored.includes(FAKE_TOKEN));
llm.close();
console.log(`requests: ${llm.log.map((r) => `${r.method} ${r.path}`).join(", ")}`);
console.log(failures.length ? `FAILED:\n${failures.join("\n")}` : `APP AI SETTINGS WORKED. Screenshots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
