# App AI: your own model, inside W4

W4 gets built-in AI features that run on **your** model. This isn't an agent in
the room. W4 calls the model you picked, from your device, with your API key or with
the LiteLLM/Bedrock setup this computer already has. The text you choose goes from your
device straight to the model's provider. W4's servers never see it or the key.
Conversations stay end-to-end encrypted between people. A request to the model is an
exception you trigger yourself, and what comes back is private to you until you send it.

**Everything here sits behind one switch: App AI.** While it's off, no AI feature is
visible anywhere in W4 (see [the switch](#the-app-ai-switch)).

Status: planned (2026-12-08). The decisions below are the product owner's.

## Plans

| # | Plan | What |
|---|---|---|
| 1 | [Connection and settings](1-connection.md) | Settings → AI: the App AI switch, this device's LiteLLM/Bedrock setup or an API key, GPT or Claude by family and version, key sync, privacy. The shared `@w4/ai` package |
| 2 | [Summaries](2-summaries.md) | The private AI card. Summarize selected text, summarize the conversation so far, **Catch me up** |
| 3 | [Translate and Explain](3-translate-explain.md) | Translate a message (under its bubble) or a selection; explain a term, code or a quote in context |
| 4 | [Writing](4-writing.md) | **Rewrite** your draft in the composer (shorter, friendlier, formal, fixed, translated); **Draft a reply** |
| 5 | [Action items and dates](5-action-items.md) | Find who does what and when; a **shared checklist app** everyone can tick; add dates to your calendar |

## Decisions

| Question | Decision |
|---|---|
| Can AI be turned off? | **One App AI switch.** It's off by default; while it's off, no AI feature shows anywhere. |
| Where do results show? | A **private card only you see** (Copy, Regenerate, Send to chat). Translations show **under the bubble**, only for you. |
| How does W4 reach a model? | (1) **This device's setup**: the LiteLLM/Bedrock config Claude Code already uses on this computer (desktop only). (2) **An API key**: OpenAI (GPT) or Anthropic (Claude). |
| Platforms | **Mac (and Windows/Linux), iPhone and Android in the first version.** Phones support only the API key. |
| What follows you across devices | **The API key does** (with its model choice), end-to-end encrypted to your own verified devices. **The device setup never leaves the device.** |
| Choosing a model | **Vendor** (GPT, Claude) → **family** (Sol, Astra, Luna, Terra; Opus, Sonnet, Haiku, Fable) → **version**. |
| When is text sent? | **Only when you ask.** Nothing runs in the background. Catch me up **offers a chip** and runs only when tapped; translation is **on request**, with no auto-translate. |
| Action items, sent to the chat | A **shared checklist app** everyone in the room can tick. |
| Search by meaning | **Dropped for now.** |

## The App AI switch

- It's the first row of Settings → AI. It's **off by default** and set **per device**. Turning it on
  shows the privacy note once ("Text you choose is sent to …"), then the connection and model sections.
- **A feature shows only when it can run:** App AI is on, a connection works, a model is
  picked, and that feature's own switch is on. When any of these is missing, the feature isn't
  there at all: no greyed-out items, no "set up AI" teasers.
- **One gate for every entry point:** `useAi((s) => s.can(feature))` in the renderer, read by
  menus (`message-menu.tsx`, `MessageSheet.tsx`), the composer, the conversation header, chips,
  ⌘K (`palette-items.tsx`) and the thread header. On desktop, main owns the state, so the
  website right-click menu (`main/oldweb/context-menu.ts`) checks the same gate.
- **Shortcuts:** AI shortcuts aren't registered, and aren't listed in Settings → Shortcuts, while App AI is off.
- **Turning it off** cancels running requests, closes cards, removes translations under bubbles
  and drops every result held in memory. Saved keys stay saved; removing a key is a separate action.
- **Not gated:** the "AI summary · model" line on a message someone else *sent* to the chat.
  That describes their message, so everyone sees it. Settings → AI itself is never gated either.
- **A synced key arriving on a device with App AI off** turns nothing on. Settings → AI there says
  "A key from your Mac is ready. Turn on App AI to use it."

## What each feature sends to the model

| Feature | Where you start it | What leaves the device |
|---|---|---|
| Summarize selection | right-click a selection (messages, websites); phones: long-press → Summarize | the selection, plus names or the page title and URL |
| Summarize conversation | header menu, ⌘K, ⇧⌘S, the thread's header | the conversation, up to 2,000 messages |
| Catch me up | the chip with 30+ new messages; conversation menu; ⌘K | the new messages, plus 20 before them for context |
| Translate | message menu; a selection | the message or the selection |
| Explain | a selection; message menu | the selection, plus the 15 messages before it, or the paragraph around it on a website |
| Rewrite | the composer's ✦, right-click in the composer, ⌘J | **your draft only** |
| Draft a reply | message menu; the composer's ✦ when it's empty | the last 30 messages, plus 10 of yours (for your tone) |
| Action items and dates | summary and catch-up cards; conversation and message menus | the conversation or the selection |

## Shared building blocks

- **`@w4/ai`** (plan 1): one fetch-only implementation for Electron main and the phone web view.
  It holds the adapters, the model catalog, structured output, the transcript builder, the prompts,
  script detection and `.ics` writing.
- **The AI card** (plan 2): private and streaming. It has citations that jump to the message, and
  **follow-up questions** that turn it into a small private chat held in memory. Translate,
  Explain, Action items and the summaries all use it.
- **Transcripts with references:** each line gets a short ref (`[12]`) mapped to its event id,
  so results can point back to messages.
- **Structured output** for anything the UI parses (translations, reply options, action items):
  JSON schema, validated with zod. This was checked through this Mac's LiteLLM for Claude Haiku 5.5
  and GPT-6 Astra on 2026-12-08.

## Phases

Each feature phase lands on the Mac, iPhone and Android together. Phones get the API-key
path in phase 2, so every later phase ships on all three.

| # | Phase | Done when |
|---|---|---|
| 0 | **Spikes** (1 day): direct OpenAI ids and `/v1/responses`; CORS from both phone web views; `net.fetch` through Zscaler; paging without moving the timeline; structured output on the direct APIs; **people-owned shared apps** ([plan 5](5-action-items.md#spike-a-shared-app-without-an-agent)) | each has a yes or no, written in its plan |
| 1 | `@w4/ai` package | unit tests pass (**done** 2026-12-08) |
| 2 | Connection: desktop main, the phone bridge, Settings → AI with the App AI switch and the model picker | desktop and phone harness: on/off hides everything; detect, test, pick (**done** 2026-12-08) |
| 3 | The AI card, Summarize selection, Send to chat | harness on all three (**done** 2026-12-08) |
| 4 | Summarize conversation, Catch me up | harness (300 messages, then 140 unread) (**built** 2026-12-08: unit tests pass; `ai-catch-up-test.mjs` written, not yet run) |
| 5 | Translate, Explain | harness (Hebrew ↔ English) |
| 6 | Rewrite, Draft a reply | harness |
| 7 | Action items and dates, the `checklist` template, the calendar | two accounts tick the same checklist |
| 8 | Key sync to your verified devices | Mac → phone → removal |
| 9 | Later: direct Bedrock with an AWS profile; a manual LiteLLM URL and key; a model per feature | — |

## Spike results (phase 0, 2026-12-08)

| Spike | Result |
|---|---|
| CORS from both phone web views | **Yes.** Preflights from `capacitor://localhost` and `https://localhost` pass for OpenAI `/v1/chat/completions`, `/v1/responses`, `/v1/models` and Anthropic `/v1/messages`; Zscaler lets them through. Phones fetch directly, streaming. |
| This Mac's LiteLLM | **Yes.** 54 aliases from `/v1/model/info` (modes chat, responses, batch, embedding); `/v1/chat/completions` streams SSE for Claude and GPT aliases. A fixture without secrets is in `packages/ai/test/fixtures`. |
| Direct OpenAI ids, `/v1/responses`, structured output on the direct APIs | **Not checkable here** (no direct keys on this Mac). Built from the APIs' documented shapes and tested against the fake server; to be confirmed with a real key. |
| Paging without moving the timeline | **No** through `paginate` (it scrolls the live timeline back). History for summaries is read with `createMessagesRequest` and decrypted per event instead. |
| People-owned shared apps | `reduceAppStates` takes any sender's update and keeps the highest version, whole. A `people` card needs per-item merging (newest write per key, by server time) and updates only from joined members: built in phase 7. |
| `net.fetch` through Zscaler | **Yes.** From Electron main, Settings → AI found Claude Code's setup and listed this Mac's LiteLLM (25 models, Claude Sonnet 5.5 picked). |

## Decided (2026-12-08)

The open questions, answered by the product owner:

- **The App AI switch is per device.** Each device opts in to sending text; a synced key turns nothing on.
- **GPT Terra and Claude Fable are in the picker** when the connection serves them, with the six families.
- **The default model is Claude Sonnet, newest** (or the first family the connection serves).
- **Others in the room aren't told** when someone uses AI on the conversation. A result is marked only when it's sent to the chat.
- **No tokens or cost on the card** in v1.
