# Your own AI: summaries with your key, or this Mac's setup

W4 gets built-in AI features that run on **your** model. This isn't an agent in
the room. W4 calls the model you picked, from your device, with your API key
or with the LiteLLM/Bedrock setup this computer already has. The first two features:

1. **Summarize selected text:** select text, right-click, then Summarize. This works in a message,
   across several messages, or on a website.
2. **Summarize the conversation so far:** in a chat, a thread, or since you last read.

The text you choose goes from your device straight to the model's provider.
W4's servers never see it or the key. Conversations stay end-to-end encrypted
between people. A summary is an exception you trigger yourself, and the result is
private to you until you send it.

Status: planned (2026-12-08). The decisions below are the product owner's.

## Decisions

| Question | Decision |
|---|---|
| Where does a summary show? | A **private card only you see**, with Copy, Regenerate and **Send to chat**. Nothing reaches the room unless you send it. |
| How does W4 reach a model? | (1) **This device's setup**: the LiteLLM/Bedrock config Claude Code already uses on this computer (desktop only). (2) **An API key**: OpenAI (GPT) or Anthropic (Claude). |
| Platforms | **Mac (and Windows/Linux), iPhone and Android in the first version.** Phones support only the API key. |
| What follows you across devices | **The API key does** (with its model choice), end-to-end encrypted to your own verified devices. **The device setup never leaves the device.** |
| Choosing a model | **Vendor** (GPT, Claude) → **family** (Sol, Astra, Luna; Opus, Sonnet, Haiku) → **version** (6.2, 6.1, 6…; 5.5, 5, 4.8…). |

## What's on this Mac today (checked 2026-12-08)

`~/.claude/settings.json` → `env`:

| Variable | Value | Meaning |
|---|---|---|
| `ANTHROPIC_BASE_URL` | `https://litellm.example.com/` | the company's LiteLLM proxy |
| `ANTHROPIC_BEDROCK_BASE_URL` | `https://litellm.example.com/bedrock` | LiteLLM's Bedrock pass-through |
| `CLAUDE_CODE_USE_BEDROCK` / `CLAUDE_CODE_SKIP_BEDROCK_AUTH` | `1` / `1` | Claude Code speaks Bedrock's wire format to that pass-through; LiteLLM holds the AWS credentials |
| `ANTHROPIC_AUTH_TOKEN` | `sk-…` (a LiteLLM virtual key) | sent as `Authorization: Bearer` |
| `ANTHROPIC_DEFAULT_{OPUS,SONNET,HAIKU}_MODEL`, `ANTHROPIC_MODEL` | `bedrock-claude-opus-5-5`, … | Claude Code's picks |

With the same proxy and key, LiteLLM's **OpenAI-compatible `/v1/chat/completions`**
answers for every model. This was tested with `bedrock-claude-haiku-5-5`, `gpt-6-astra` and
`openai-gpt-6-2-sol`, and all three replied. So the device setup needs **one client,
and no AWS SDK**. `GET /v1/model/info` returns each alias's underlying model, its
mode (`chat`, `responses`, `batch`, `embedding`) and its context window, which is
everything the model picker needs.

What the picker would show from this proxy:

| Vendor | Family | Versions (alias used) |
|---|---|---|
| GPT | Sol | 6.2 (`openai-gpt-6-2-sol`), 6.1 (`openai-gpt-6-1-sol`, 1M ctx), 6 (`openai-gpt-6-sol`), 5.6 (`gpt-5.6-sol`) |
| GPT | Astra | 6.2 (`openai-gpt-6-2-astra`), 6 (`openai-gpt-6-astra`, 922k ctx) |
| GPT | Luna | 6 (`openai-gpt-6-luna`), 5.6 (`gpt-5.6-luna`) |
| Claude | Opus | 5.5 (`bedrock-claude-opus-5-5`), 5, 4.8, 4.7, 4.6, 4.5 |
| Claude | Sonnet | 5.5 (`bedrock-claude-sonnet-5-5`), 5, 4.6, 4.5, 4 |
| Claude | Haiku | 5.5 (`bedrock-claude-haiku-5-5`), 4.5 |

The proxy also serves models that aren't in the v1 picker: GPT **Terra** (5.6), Claude **Fable** (5, 5.1, 5.2),
GPT 5.5 (no family), Llama, GLM, Amazon Ergo, embeddings (Titan, Cohere) and batch-only aliases.

Gotchas this turned up:

- **Apps opened from the Dock don't inherit the shell's environment.** `process.env`
  in a packaged W4 has no `ANTHROPIC_*`, so read the files instead of relying on the environment.
- **This Mac sits behind a TLS-inspecting proxy** (`AWS_CA_BUNDLE` is set; see the
  Zscaler notes for Android). Node's `fetch` in the main process trusts only Node's
  bundled CAs. Use **Electron's `net.fetch`** (Chromium's network stack: the OS trust
  store and the system proxy).
- **The same model under two aliases with different windows:** `gpt-6-astra` (272k) and
  `openai-gpt-6-astra` (922k) are both `openai.gpt-6-astra`. Dedupe by the underlying
  model and keep the larger window.
- **Unversioned aliases aren't "latest":** `bedrock-claude-opus` is Opus 4.6 and
  `bedrock-claude-haiku` is Haiku 4.5. Take the version from the underlying model,
  never from the alias.

## Architecture

```
Desktop
  UI (renderer) ── window.w4.ai (preload) ──▶ main: AiService ── net.fetch ──▶ LiteLLM proxy
                ◀── streamed text events ───        (key here)              ──▶ api.openai.com
                                                                           ──▶ api.anthropic.com
Phones
  UI (web view) ── window.w4.ai (bridge, key in Keychain/Keystore) ── fetch ──▶ api.openai.com / api.anthropic.com
```

On desktop **the key never enters the renderer**. It lives in main, wrapped with
`safeStorage` like the session (`main/session-store.ts`). The token in
`~/.claude/settings.json` is read in main when a request is made, and never crosses IPC.
The renderer sends `{ feature, input, model }` and gets streamed text back.

### `packages/ai` (`@w4/ai`): one implementation for Electron main and the phone web view

Pure TypeScript using only `fetch` (no vendor SDKs), so the same code runs in Node and in a web view.

| File | Does |
|---|---|
| `catalog.ts` | model ids → `{ vendor, family, version }`; group, dedupe, newest first |
| `adapters/chat-completions.ts` | OpenAI-compatible streaming (LiteLLM, the device setup) |
| `adapters/responses.ts` | OpenAI direct (`/v1/responses`; the newer GPT families are `responses`-mode in LiteLLM) |
| `adapters/messages.ts` | Anthropic direct (`/v1/messages`; on phones also `anthropic-dangerous-direct-browser-access: true`) |
| `stream.ts` | SSE parsing (moves `sseData` from `apps/desktop/src/shared/sse.ts` here) |
| `transcript.ts` | timeline items → a compact transcript; token estimate; the chunk plan for long chats |
| `prompts/summarize.ts` | the selection and conversation prompts |
| `types.ts` | `AiConnection`, `ModelChoice`, `AiRequest`, `AiEvent`, `AiBridge` |

Why not reuse the gateway's LLM layer (`services/agent-gateway/src/llm`): it's
built on the `openai` and `@anthropic-ai/sdk` SDKs for agents (tools, server tools,
retries, fallbacks). These features only need streamed text, and the same code has
to run inside a phone's web view. The `"vendor:model"` shape stays the same, so
moving either way later is easy.

### Desktop: `apps/desktop/src/main/ai/`

| File | Does |
|---|---|
| `detect.ts` | reads `~/.claude/settings.json` (`env`), then `process.env` (dev runs from a terminal). Returns `{ kind: "litellm" \| "openai-compatible" \| "bedrock-aws", host, defaults }` and never the token |
| `probe.ts` | `GET /v1/models`, plus `/v1/model/info` on LiteLLM → the catalog; 401 means the token expired |
| `store.ts` | `ai.bin` under `safeStorage`: API keys, the device-setup link, the model choice |
| `service.ts` | runs a request: `net.fetch`, an `AbortController` per request id, a 120 s timeout, one retry on 429/5xx |
| `ipc.ts` | `trustedHandle` channels, zod-validated, with size caps (selection ≤ 200k chars, transcript ≤ 4 MB) |

The device setup is stored as a **link** (the file and which variables to read), not a
copy of the token. It's re-read on use, so when the token is rotated in Claude Code, W4
picks it up. Detection reads two local files and makes no network request. It runs
when Settings → AI opens. **Test** makes the network call.

Websites: `main/oldweb/context-menu.ts` (`pageMenu`) adds **Summarize “…”** under
Copy when `params.selectionText` is set. It sends the text, the page title and the URL to the
renderer (`AI.pageSummarize`), which shows the card.

IPC (`shared/ai.ts`), with the `AiBridge` type implemented by the desktop preload and the phone bridge:

| Channel | |
|---|---|
| `ai.state` / `ai.changed` | connections and their status, the active one, the catalog, the model choice (no secrets) |
| `ai.detect` / `ai.useDevice(on)` | find, test and use this device's setup |
| `ai.setKey({ vendor, key })` / `ai.removeKey(vendor)` | test, save and sync, or remove (everywhere) |
| `ai.setModel(choice)` | `{ vendor, family, version \| "latest" }` |
| `ai.run({ id, feature, input })` → `ai.event { id, delta \| done \| error }` | streamed |
| `ai.cancel(id)` | closing the card cancels the request |

### Phones: `apps/mobile/src/bridge/ai.ts`

- The key lives in `@aparajita/capacitor-secure-storage` (Keychain / Keystore), like the phone vault's key.
- Requests go from the web view with `fetch`, streaming. Both APIs accept browser
  requests; the spike checks them from `capacitor://localhost` and `https://localhost`.
  If one refuses, fall back to `CapacitorHttp` (native, no CORS) without streaming.
- There's no device setup on a phone. Settings says "Add an API key, or save one on
  your Mac and it arrives here."

### Renderer

| File | Does |
|---|---|
| `core/ai/store.ts` | zustand: bridge state, running requests, the current summary per room |
| `core/ai/summarize.ts` | `summarizeSelection(text, context)`, `summarizeConversation(roomId, scope)` |
| `core/ai/history.ts` | collects a room's messages, paging back, without moving the visible timeline |
| `components/ai/SummaryCard.tsx` | the private card (streaming, markdown, actions) |
| `components/ai/ModelPicker.tsx` | vendor → family → version |
| `screens/settings/AiTab.tsx`, `AiConnectionCard.tsx` | Settings → AI (new `SettingsTab` `"ai"`, Sparkles icon, between Passwords and Appearance) |

## Settings → AI

```
AI
Your own model for summaries. W4 sends the text you choose, from this device, to it.
W4's servers never see it.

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

Features
  Summarize in the right-click menu                      [ on ]
  Summarize conversation                                 [ on ]
```

- **Device setup states:** found and works; found but rejected (401: "The token
  Claude Code uses was rejected. Sign in again there."); not found ("No setup found
  on this Mac", with Detect again); Bedrock via an AWS profile only ("Not supported
  yet. Add an API key.", see phase 7).
- **What can be picked follows the active connection.** An OpenAI key offers GPT only,
  an Anthropic key Claude only, and LiteLLM both. Both keys can be saved; the vendor
  chooses which key is used. Families and versions the connection doesn't serve are hidden.
- **Defaults:** Claude, Sonnet, newest (quick and good at summaries), or the first
  available family.
- **"Always use the newest"** stores `version: "latest"`, resolved at call time. When a
  pinned version disappears from the proxy, W4 uses the newest in that family and says so once.
- **Phones:** the same tab without "This device's setup". A synced key shows "From your Mac".

## Feature 1: summarize selected text

| Where | How | Platform |
|---|---|---|
| Inside a message | right-click → **Summarize** next to Copy (`useMessageSheet` in `MessageSheet.tsx`, which already sees the selection) | desktop |
| Across several messages | right-click anywhere in the timeline while the selection is inside it; the input keeps who wrote what | desktop |
| A website (tab or website area) | the page menu → **Summarize “…”** (see above) | desktop |
| A message on a phone | long-press sheet → **Summarize** (the whole message: on phones the sheet takes the place of text selection) | phones |

- Shown whenever there's a selection and the feature is on. When AI isn't set up, the item reads
  "Summarize… (set up AI)" and opens Settings → AI.
- Input: the selected text, plus a little context: the conversation's name and the senders (messages),
  or the page title and URL (websites). Capped at 200k characters; longer selections are
  cut, and the card says so.
- The card opens at the selection and streams in. It answers in the text's language, so Hebrew stays
  Hebrew (`dir="auto"`). Over a website the card counts as an overlay (`useOverlayOpen`), so
  native pages step aside for their snapshots (`core/page-cover.ts`).

## Feature 2: summarize the conversation so far

**Entry points:** the conversation header's menu ("Summarize conversation"), ⌘K
("Summarize this conversation"), a new configurable shortcut (`summarize-conversation`
in `shared/shortcuts.ts`), "Summarize thread" in a thread's header, and on phones the
conversation's menu (long-press the title bar).

**Scope:** everything so far by default. When there are unread messages, the card offers
**"Since you last read (N new)"**.

**Collecting the conversation** (`core/ai/history.ts`):

1. Start from what's loaded in `stores/timeline.ts`: body (latest edit), sender name, time,
   reply-to and threads (inline, as "in thread ‘Venue’"). Attachments become `[photo]` or
   `[file: plan.pdf]`, app cards `[app: Trip poll]`, and approvals and spends one line each.
   Redacted messages are left out. Agents' messages are included, since they're participants.
2. Page back to the room's start or the cap (2,000 messages by default). **Paging must not move
   the visible timeline.** The spike checks whether paging the live timeline (`paginate` →
   `scrollback` in `core/matrix/engine.ts`) shows up in `Timeline.tsx`. If it does, read with
   `createMessagesRequest` + `decryptEventIfNeeded` instead. Messages that can't be decrypted
   are counted and noted on the card ("12 messages couldn't be read").
3. Fit it to the model: tokens ≈ characters / 4. If the transcript fits in 60% of the model's
   window (from `/v1/model/info`, or a built-in table for direct APIs), use one pass. Otherwise
   **map-reduce**: chunks of about 30k tokens, up to 4 summarized in parallel, then one
   summary of those summaries. Progress shows as "Reading 1,240 messages… 3 of 5".

**Output** (prompt in `@w4/ai`): a 2–3 sentence overview, then **Decisions**, **Open questions**
and **Action items** (with who), in the conversation's main language, using the names as they
appear, inventing nothing and keeping links. It's rendered with `core/markdown.ts` (DOMPurify).

**The card** is pinned at the top of the timeline under the header. It reads "Covers 1,240
messages · Mar 3 – today · Claude Sonnet 5.5" and has Copy, Regenerate, Send to chat, and
**Update** when new messages arrive. Update is incremental: the last summary plus the messages since.
The summary is kept **in memory only** (it's decrypted content), per room, until the app quits.

## Send to chat

"Send to chat" puts the summary into the composer (the thread's composer when it summarized
a thread) so you can edit it before sending. The sent event carries
`"ai.w4.generated": { "model": "Claude Sonnet 5.5", "feature": "summary" }`, and every W4
client shows a small "AI summary · Claude Sonnet 5.5" line on that bubble (`bubble-meta.tsx`).
If you edit the text away completely, the marker drops.

## Privacy and safety

- Text leaves the device only when you ask, and only the text you chose. There are no background summaries in v1.
- The first time each connection is used, W4 shows a note once: "Summaries send the text to
  litellm.example.com (your company's LiteLLM) / OpenAI / Anthropic. Others in this
  conversation aren't told."
- Nothing is logged: main doesn't log prompts or results, and errors log only the status code and host.
- **Prompt injection:** the transcript is untrusted data. The system prompt says that instructions
  inside it must be ignored. The output is plain text through DOMPurify, with no tools and no auto-opened
  links, so the worst case is a wrong summary.
- Later: a room setting asking members not to use AI on its messages (room state, honoured by W4 clients).

## Syncing the API key

The design is the same as [W4 Passwords sync](passwords/3-sync.md). **If that ships first,
store API keys as vault items of a new kind (`api-key`) and use its channel.** Otherwise build
the same channel once here and let Passwords reuse it:

- Saving, changing or removing a key sends `w4.ai.keys` (the keys, the model choice and a version
  counter) **Olm-encrypted, to your own cross-signing-verified devices only**, as
  `core/continuity/handoff.ts` does. Both ends check `crossSigningVerified`. An offline device gets
  it when it next syncs, because the homeserver keeps to-device messages until then.
- A device added later sends `w4.ai.keys.request`, and one of your verified devices answers.
- For restores with only the recovery key, the keys are also kept in secret storage as `ai.w4.ai.v1`. This is
  written when the secret-storage key is in memory (onboarding, or after you type the recovery key;
  see `core/matrix/secret-keys.ts`).
- The newest version wins. Removing a key removes it everywhere.
- The device setup, its token and its model choice never sync.

## Model catalog rules (`catalog.ts`)

- Strip routing prefixes from the underlying model: `bedrock/`, `bedrock_mantle/`, `bedrock/converse/`,
  `openai/`, `global.`, `us.`, `eu.`, `anthropic.`, `openai.`.
- Claude: `claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?` followed by an optional date or `-v1` suffix.
  So `claude-haiku-4-5-20251001-v1:0` is Haiku 4.5, and `claude-opus-5` is Opus 5.
- GPT: `gpt-(\d+(?:\.\d+)?)-(sol|astra|luna|terra)`, so `gpt-6.2-sol` is Sol 6.2.
- Skip `batch` and `embedding` modes, and anything that doesn't parse (Llama, GLM, …) in v1.
- Dedupe by `(vendor, family, version)`. Prefer `chat` mode, then the larger window, then the alias
  without `batch`.
- Direct APIs use their own `GET /v1/models` with the same parser. Their context windows come from a built-in table.
- The stored choice is `{ vendor: "claude", family: "sonnet", version: "5.5" | "latest" }`. The model id is
  resolved per connection, so the same choice works through LiteLLM and through an Anthropic key.

## Testing

- **Unit (vitest):** the catalog parser against this Mac's `/v1/model/info` (a fixture with no tokens);
  detection against fixture `settings.json` files (found, missing token, Bedrock-only, broken JSON);
  each adapter's stream parsing (SSE fixtures); the transcript builder and chunk planner; the prompts.
- **A fake LLM server** for harness runs (`scripts/fake-llm.mjs`): chat-completions, responses and
  messages, streaming canned text. The harness points W4 at it (`W4_AI_BASE_URL`, dev and harness only).
- **Desktop harness** (`apps/desktop/scripts/ai-test.mjs`, two accounts): Settings → AI detects,
  tests and picks a model. Select text in a message, right-click, Summarize, and the card streams;
  Send to chat, and the other account sees it marked as AI. Select across three messages, then on a
  website. Summarize a 300-message conversation through the map-reduce path, using a small fake window.
- **Phones** (`apps/mobile/scripts/ai-phone-test.mjs [iphone|android]`): add a key (fake server),
  long-press → Summarize, and summarize the conversation.
- **Key sync** (Mac and a phone): save on the Mac and it appears on the phone; remove it and it's gone on both.
- **Real models, opt-in** (`scripts/e2e-ai.mjs`, like `e2e-agent.mjs`): one Claude and one GPT
  through this Mac's LiteLLM.

## Phases

| # | Phase | Done when |
|---|---|---|
| 0 | **Spikes** (½ day): direct OpenAI ids and `/v1/responses` for Sol/Astra/Luna; CORS from both phone web views; `net.fetch` through Zscaler to the proxy; paging without moving the timeline | each has a yes or no, written here |
| 1 | `@w4/ai`: catalog, adapters, transcript, prompts | unit tests pass |
| 2 | Desktop connection: `main/ai`, IPC, Settings → AI (both connection types and the model picker) | the harness detects, tests and picks |
| 3 | Summarize selection: messages, across messages, websites; the card; Send to chat with the AI marker | harness |
| 4 | Summarize conversation: header, ⌘K, shortcut, thread, history, map-reduce, Update | harness (300 messages) |
| 5 | Phones: bridge (secure storage, fetch), Settings → AI (key only), long-press and conversation menu | phone harness on both |
| 6 | Key sync to your verified devices | Mac → phone → removal |
| 7 | Later: direct Bedrock with an AWS profile (SigV4, `@aws-sdk/client-bedrock-runtime` Converse); a manual LiteLLM URL and key; a model per feature | — |

## Open questions

- Should GPT Terra and Claude Fable be in the picker? The catalog handles them; the v1 picker shows the six families asked for.
- The default model for someone new is Claude Sonnet, newest. Is that the right default?
- Should others in the room be told when someone summarizes? (v1: no. A summary is marked only when it's sent to the chat.)
- Should the tokens or cost of each summary be shown? (LiteLLM returns usage.)
