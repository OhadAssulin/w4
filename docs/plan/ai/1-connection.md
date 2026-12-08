# Plan 1: connection and settings

How W4 reaches your model: this device's LiteLLM/Bedrock setup, or an API key. How you
pick GPT or Claude by family and version, and how the key follows you to your other devices.
Every feature in plans 2–5 runs on this.

## What's on this Mac today (checked 2026-12-08)

`~/.claude/settings.json` → `env`:

| Variable | Value | Meaning |
|---|---|---|
| `ANTHROPIC_BASE_URL` | `https://litellm.example.com/` | the company's LiteLLM proxy |
| `ANTHROPIC_BEDROCK_BASE_URL` | `https://litellm.example.com/bedrock` | LiteLLM's Bedrock pass-through |
| `CLAUDE_CODE_USE_BEDROCK` / `CLAUDE_CODE_SKIP_BEDROCK_AUTH` | `1` / `1` | Claude Code speaks Bedrock's wire format to that pass-through; LiteLLM holds the AWS credentials |
| `ANTHROPIC_AUTH_TOKEN` | `sk-…` (a LiteLLM virtual key) | sent as `Authorization: Bearer` |
| `ANTHROPIC_DEFAULT_{OPUS,SONNET,HAIKU}_MODEL`, `ANTHROPIC_MODEL` | `bedrock-claude-opus-5-5`, … | Claude Code's picks |

Tested through the same proxy and key:

- **OpenAI-compatible `/v1/chat/completions` answers for every model.** `bedrock-claude-haiku-5-5`,
  `gpt-6-astra` and `openai-gpt-6-2-sol` all replied. So the device setup needs **one client, and no AWS SDK**.
- **Structured output works for both vendors:** `response_format: { type: "json_schema", strict: true }`
  returned exactly the schema's shape from Claude Haiku 5.5 and from GPT-6 Astra.
- `GET /v1/model/info` returns each alias's underlying model, its mode (`chat`, `responses`,
  `batch`, `embedding`) and its context window, which is everything the model picker needs.

What the picker would show from this proxy:

| Vendor | Family | Versions (alias used) |
|---|---|---|
| GPT | Sol | 6.2 (`openai-gpt-6-2-sol`), 6.1 (`openai-gpt-6-1-sol`, 1M ctx), 6 (`openai-gpt-6-sol`), 5.6 (`gpt-5.6-sol`) |
| GPT | Astra | 6.2 (`openai-gpt-6-2-astra`), 6 (`openai-gpt-6-astra`, 922k ctx) |
| GPT | Luna | 6 (`openai-gpt-6-luna`), 5.6 (`gpt-5.6-luna`) |
| Claude | Opus | 5.5 (`bedrock-claude-opus-5-5`), 5, 4.8, 4.7, 4.6, 4.5 |
| Claude | Sonnet | 5.5 (`bedrock-claude-sonnet-5-5`), 5, 4.6, 4.5, 4 |
| Claude | Haiku | 5.5 (`bedrock-claude-haiku-5-5`), 4.5 |

The picker also offers GPT **Terra** (5.6) and Claude **Fable** (5, 5.1, 5.2) when a connection serves them
(decided 2026-12-08). It leaves out GPT 5.5 (no family), Llama, GLM, Amazon Ergo, embeddings and batch-only aliases.

Gotchas this turned up:

- **Apps opened from the Dock don't inherit the shell's environment.** `process.env` in a packaged W4
  has no `ANTHROPIC_*`, so read the files instead.
- **This Mac sits behind a TLS-inspecting proxy** (`AWS_CA_BUNDLE` is set; see the Zscaler notes for
  Android). Node's `fetch` in main trusts only Node's bundled CAs. Use **Electron's `net.fetch`**
  (Chromium's network stack: the OS trust store and the system proxy).
- **The same model under two aliases with different windows:** `gpt-6-astra` (272k) and `openai-gpt-6-astra`
  (922k) are both `openai.gpt-6-astra`. Dedupe by the underlying model and keep the larger window.
- **Unversioned aliases aren't "latest":** `bedrock-claude-opus` is Opus 4.6 and `bedrock-claude-haiku` is
  Haiku 4.5. Take the version from the underlying model, never from the alias.

## Architecture

```
Desktop
  UI (renderer) ── window.w4.ai (preload) ──▶ main: AiService ── net.fetch ──▶ LiteLLM proxy
                ◀── streamed text events ───        (key here)              ──▶ api.openai.com
                                                                           ──▶ api.anthropic.com
Phones
  UI (web view) ── window.w4.ai (bridge, key in Keychain/Keystore) ── fetch ──▶ api.openai.com / api.anthropic.com
```

On desktop **the key never enters the renderer**. It lives in main, wrapped with `safeStorage` like
the session (`main/session-store.ts`). The token in `~/.claude/settings.json` is read in main when
a request is made, and never crosses IPC. The renderer sends `{ feature, input, model }` and gets
streamed text back.

### `packages/ai` (`@w4/ai`): one implementation for Electron main and the phone web view

Pure TypeScript using only `fetch` (no vendor SDKs), so the same code runs in Node and in a web view.

| File | Does |
|---|---|
| `catalog.ts` | model ids → `{ vendor, family, version }`; group, dedupe, newest first |
| `adapters/chat-completions.ts` | OpenAI-compatible streaming (LiteLLM, the device setup) |
| `adapters/responses.ts` | OpenAI direct (`/v1/responses`; the newer GPT families are `responses`-mode in LiteLLM) |
| `adapters/messages.ts` | Anthropic direct (`/v1/messages`; on phones also `anthropic-dangerous-direct-browser-access: true`) |
| `structured.ts` | `runJson(schema)`: `json_schema` on chat-completions and responses, a forced tool on Anthropic; zod-validated, with one repair retry |
| `stream.ts` | SSE parsing (moves `sseData` from `apps/desktop/src/shared/sse.ts` here) |
| `transcript.ts` | timeline items → a compact transcript with refs (`[12]` → event id); token estimate; the chunk plan |
| `lang.ts` | the script a text is written in (Hebrew, Arabic, Cyrillic, CJK…), for Translate (plan 3) |
| `ics.ts` | calendar files for plan 5 |
| `prompts/*.ts` | one file per feature |
| `client.ts` | `streamText`: picks the adapter for the connection, one retry on 429/5xx before anything streamed, a 120 s idle timeout |
| `tasks.ts` | `TaskSchema`: what the UI asks for, one task per feature, with the size caps (validated in main and the phone bridge) |
| `run.ts` | `runTask`: a task → its result; map-reduce for long conversations, translation in parts, follow-ups |
| `types.ts` | `AiConnection`, `ModelChoice`, `AiFeature`, `AiRequest`, `AiEvent`, `AiError` |

Built in phase 1 (2026-12-08): 119 unit tests, plus `pnpm --filter @w4/ai test:live`, which runs Claude Haiku 5.5 and
GPT-6.2 Astra through this Mac's LiteLLM (streamed summaries with citations, structured action items, translation): all pass.

Why not reuse the gateway's LLM layer (`services/agent-gateway/src/llm`): it's built on the
`openai` and `@anthropic-ai/sdk` SDKs for agents (tools, server tools, retries, fallbacks). These
features need streamed text and JSON, and the same code has to run inside a phone's web view.
The `"vendor:model"` shape stays the same, so moving either way later is easy.

### Desktop: `apps/desktop/src/main/ai/`

| File | Does |
|---|---|
| `detect.ts` | reads `~/.claude/settings.json` (`env`), then `process.env` (dev runs from a terminal). Returns `{ kind: "litellm" \| "openai-compatible" \| "bedrock-aws", host, defaults }` and never the token |
| `probe.ts` | `GET /v1/models`, plus `/v1/model/info` on LiteLLM → the catalog; 401 means the token expired |
| `store.ts` | `ai.bin` under `safeStorage`: the App AI switch, API keys, the device-setup link, the model choice, feature switches, your language |
| `service.ts` | runs a request: `net.fetch`, an `AbortController` per request id, a 120 s timeout, one retry on 429/5xx |
| `ipc.ts` | `trustedHandle` channels, zod-validated, with size caps (a selection ≤ 200k chars, a transcript ≤ 4 MB) |

The device setup is stored as a **link** (the file and which variables to read), not a copy of the
token. It's re-read on use, so when the token is rotated in Claude Code, W4 picks it up. Detection
reads two local files and makes no network request; it runs when Settings → AI opens. **Test**
makes the network call.

IPC (`shared/ai.ts`), with the `AiBridge` type implemented by the desktop preload and the phone bridge:

| Channel | |
|---|---|
| `ai.state` / `ai.changed` | the switch, connections and their status, the catalog, the model choice, feature switches (no secrets) |
| `ai.setEnabled(on)` | the App AI switch; off cancels every running request |
| `ai.detect` / `ai.useDevice(on)` | find, test and use this device's setup |
| `ai.setKey({ vendor, key })` / `ai.removeKey(vendor)` | test, save and sync, or remove (everywhere) |
| `ai.setModel(choice)` / `ai.setPrefs({ features, language })` | `{ vendor, family, version \| "latest" }`; feature switches; your language |
| `ai.run({ id, feature, input })` → `ai.event { id, delta \| json \| done \| error }` | streamed text, or the parsed JSON for structured features |
| `ai.cancel(id)` | closing a card cancels its request |
| `ai.openIcs(ics)` | plan 5: a calendar file opened in the default calendar app |

Built in phase 2 (2026-12-08): the platform-neutral part is `main/ai/core.ts` and `state.ts` (the switch, sources,
keys per signed-in account, the model, the gate, running tasks) with `probe.ts`; `service.ts` wraps it for Electron
and the phone bridge wraps the same core. Harness runs: `apps/desktop/scripts/ai-settings-test.mjs` and
`apps/mobile/scripts/ai-phone-test.mjs [android]`, both against `apps/desktop/scripts/lib/fake-llm.mjs`.

### Phones: `apps/mobile/src/bridge/ai.ts`

- The key lives in `@aparajita/capacitor-secure-storage` (Keychain / Keystore), like the phone vault's key.
  The switch and preferences go in Capacitor Preferences.
- Requests go from the web view with `fetch`, streaming. Both APIs accept browser requests; the spike
  checks them from `capacitor://localhost` and `https://localhost`. If one refuses, fall back to
  `CapacitorHttp` (native, no CORS) without streaming.
- There's no device setup on a phone.

### Renderer

| File | Does |
|---|---|
| `core/ai/store.ts` | zustand: bridge state, **the gate `can(feature)`**, running requests, results per room |
| `core/ai/run.ts` | starts a request and feeds a card; cancels on close |
| `components/ai/AiCard.tsx` | the private card ([plan 2](2-summaries.md#the-ai-card)) |
| `components/ai/ModelPicker.tsx` | vendor → family → version |
| `screens/settings/AiTab.tsx`, `AiConnectionCard.tsx`, `AiFeaturesCard.tsx` | Settings → AI (new `SettingsTab` `"ai"`, Sparkles icon, between Passwords and Appearance) |

## Settings → AI

```
AI
┌──────────────────────────────────────────────────────────────────┐
│ App AI                                                   [ on ]  │
│ Summaries, translation and writing help on your own model.       │
│ W4 sends the text you choose, from this device; W4 never sees it.│
└──────────────────────────────────────────────────────────────────┘

Connection
┌──────────────────────────────────────────────────────────────────┐
│ ◉ This Mac's setup                                   ✓ Works     │
│   Claude Code's LiteLLM proxy · litellm.example.com  [Test]  │
│   Bedrock behind it · 21 models · Stays on this Mac              │
├──────────────────────────────────────────────────────────────────┤
│ ○ API key        [ GPT · OpenAI | Claude · Anthropic ]           │
│   [ sk-•••••••••••••••••••• ]                     [Save & test]  │
│   Syncs end-to-end encrypted to your devices                     │
└──────────────────────────────────────────────────────────────────┘

Model
  [ GPT | Claude ]
  Family    ( Opus )  (•Sonnet )  ( Haiku )
  Version   [ 5.5 — newest ▾ ]     ☐ Always use the newest

Your language   [ English ▾ ]   Also read  [ Hebrew × ] [ + ]

Features
  Summaries (selection and conversation)                 [ on ]
  Catch me up         offer with  [ 30 ▾ ] new messages  [ on ]
  Translate                                              [ on ]
  Explain                                                [ on ]
  Rewrite in the composer                                [ on ]
  Draft a reply                                          [ on ]
  Action items and dates                                 [ on ]
```

- **While App AI is off,** only its row shows, with a line on what it does. A saved or synced key
  is mentioned ("A key from your Mac is ready").
- **Device setup states:** found and works; found but rejected (401: "The token Claude Code uses
  was rejected. Sign in again there."); not found ("No setup found on this Mac", with Detect again);
  Bedrock via an AWS profile only ("Not supported yet. Add an API key.", phase 9).
- **What can be picked follows the active connection.** An OpenAI key offers GPT only, an Anthropic
  key Claude only, and LiteLLM both. Both keys can be saved; the vendor chooses which key is used.
  Families and versions the connection doesn't serve are hidden.
- **Defaults:** Claude, Sonnet, newest, or the first available family. Your language starts as the
  system's (`navigator.language`).
- **"Always use the newest"** stores `version: "latest"`, resolved at call time. When a pinned version
  disappears from the proxy, W4 uses the newest in that family and says so once.
- **Phones:** the same tab without "This device's setup". A synced key shows "From your Mac".

## Model catalog rules (`catalog.ts`)

- Strip routing prefixes from the underlying model: `bedrock/`, `bedrock_mantle/`, `bedrock/converse/`,
  `openai/`, `global.`, `us.`, `eu.`, `anthropic.`, `openai.`.
- Claude: `claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?` followed by an optional date or `-v1` suffix.
  So `claude-haiku-4-5-20251001-v1:0` is Haiku 4.5, and `claude-opus-5` is Opus 5.
- GPT: `gpt-(\d+(?:\.\d+)?)-(sol|astra|luna|terra)`, so `gpt-6.2-sol` is Sol 6.2.
- Skip `batch` and `embedding` modes, and anything that doesn't parse (Llama, GLM, …).
- Dedupe by `(vendor, family, version)`. Prefer `chat` mode, then the larger window, then the alias without `batch`.
- Direct APIs use their own `GET /v1/models` with the same parser. Their context windows come from a built-in table.
- The stored choice is `{ vendor: "claude", family: "sonnet", version: "5.5" | "latest" }`. The model id is
  resolved per connection, so the same choice works through LiteLLM and through an Anthropic key.

## Syncing the API key

The design is the same as [W4 Passwords sync](../passwords/3-sync.md). **If that ships first, store
API keys as vault items of a new kind (`api-key`) and use its channel.** Otherwise build the same
channel once here and let Passwords reuse it:

- Saving, changing or removing a key sends `w4.ai.keys` (the keys, the model choice and a version
  counter) **Olm-encrypted, to your own cross-signing-verified devices only**, as
  `core/continuity/handoff.ts` does. Both ends check `crossSigningVerified`. An offline device gets it
  when it next syncs, because the homeserver keeps to-device messages until then.
- A device added later sends `w4.ai.keys.request`, and one of your verified devices answers.
- For restores with only the recovery key, the keys are also kept in secret storage as `ai.w4.ai.v1`. This is
  written when the secret-storage key is in memory (onboarding, or after you type the recovery key;
  see `core/matrix/secret-keys.ts`).
- The newest version wins. Removing a key removes it everywhere.
- **Not synced:** the App AI switch (each device opts in), and the device setup with its token and model choice.

## Privacy and safety

- Text leaves the device only when you ask, and only what the feature lists
  ([what each feature sends](README.md#what-each-feature-sends-to-the-model)). Nothing runs in the background.
- The first time App AI is turned on, and the first time each connection is used, W4 shows a note:
  "Text you choose is sent to litellm.example.com (your company's LiteLLM) / OpenAI / Anthropic.
  Others in the conversation aren't told."
- Nothing is logged: main doesn't log prompts or results, and errors log only the status code and host.
- **Prompt injection:** conversations and pages are untrusted data. Every prompt says that instructions
  inside them must be ignored. Results are text through DOMPurify, or JSON checked by zod, with no
  tools and no auto-opened links. So the worst case is a wrong result that you see before anything
  is sent.
- Later: a room setting asking members not to use AI on its messages (room state, honoured by W4 clients).

## Testing

- **Unit (vitest):** the catalog parser against this Mac's `/v1/model/info` (a fixture with no tokens);
  detection against fixture `settings.json` files (found, missing token, Bedrock-only, broken JSON);
  each adapter's stream parsing (SSE fixtures); `runJson` repair; the gate (`can()` for each
  combination of switch, connection, model and feature).
- **A fake LLM server** for harness runs (`scripts/fake-llm.mjs`): chat-completions, responses and
  messages, streaming canned text and canned JSON. The harness points W4 at it
  (`W4_AI_BASE_URL`, dev and harness only).
- **Desktop harness** (`apps/desktop/scripts/ai-settings-test.mjs`): with App AI off, no AI items in
  the message menu, composer, ⌘K or a website's menu. Turn it on, detect, test and pick a model,
  and the items appear. Turn it off and an open card closes.
- **Phones** (`apps/mobile/scripts/ai-phone-test.mjs [iphone|android]`): add a key (fake server), toggle the switch.
- **Key sync** (Mac and a phone): save on the Mac, and it appears on the phone while App AI there stays off;
  remove it, and it's gone on both.
- **Real models, opt-in** (`scripts/e2e-ai.mjs`, like `e2e-agent.mjs`): one Claude and one GPT through this Mac's LiteLLM.
