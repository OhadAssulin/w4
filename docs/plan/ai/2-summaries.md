# Plan 2: summaries and Catch me up

Summarize selected text, summarize the conversation so far, and catch up on what you
missed. All of them show in the private AI card, which the other plans reuse.

Every entry point here shows only when `can(feature)` is true: App AI is on, a connection
works, a model is picked, and the feature's switch is on ([the switch](README.md#the-app-ai-switch)).

## The AI card

`components/ai/AiCard.tsx`, shared by plans 2, 3 and 5.

- **Private:** only you see it. It's never stored in the room.
- **Streams in.** Markdown is rendered by `core/markdown.ts` (DOMPurify), with `dir="auto"`, so
  Hebrew reads right to left.
- **Header:** what it is and what it covers ("Summary · 1,240 messages · Mar 3 – today"), and the
  model ("Claude Sonnet 5.5").
- **Citations:** transcript lines carry refs (`[12]`, from `@w4/ai`'s `transcript.ts`), and prompts
  ask the model to cite them. The card shows each ref as a small chip that jumps to the message
  (`revealInTimeline` in `components/conversation/reveal.ts`). Refs that don't exist are dropped.
- **Follow-ups:** an "Ask about this…" field. The card becomes a small private chat with the same
  material as context, held in memory only. Anthropic gets `cache_control` on the transcript (OpenAI
  caches by itself), so follow-ups are cheap.
- **Actions:** Copy, Regenerate, Send to chat, and per feature: Update (conversation), Make a
  checklist ([plan 5](5-action-items.md)).
- **Placement:** at the selection for selection features. Pinned under the conversation header for
  conversation features. A bottom sheet on phones.
- **Closing** (✕ or Escape) cancels the request. Over a website the card counts as an overlay
  (`useOverlayOpen`), so native pages step aside for their snapshots (`core/page-cover.ts`).
- Results stay **in memory only** (they're decrypted content), per room, until the app quits or App AI is turned off.

## Summarize selected text

| Where | How | Platform |
|---|---|---|
| Inside a message | right-click → **Summarize** next to Copy (`useMessageSheet` in `MessageSheet.tsx`, which already sees the selection) | desktop |
| Across several messages | right-click anywhere in the timeline while the selection is inside it; the input keeps who wrote what | desktop |
| A website (tab or website area) | `pageMenu` in `main/oldweb/context-menu.ts` → **Summarize “…”** under Copy, when `params.selectionText` is set; main sends the text, the title and the URL to the renderer (`ai.pageAction`) | desktop |
| A message on a phone | long-press sheet → **Summarize** (the whole message: on phones the sheet takes the place of text selection) | phones |

- Input: the selected text, plus a little context: the conversation's name and the senders
  (messages), or the page title and URL (websites). It's capped at 200k characters; longer selections
  are cut, and the card says so.
- It answers in the text's language, so Hebrew stays Hebrew.

Built in phase 3 (2026-12-08): `core/ai/cards.ts` (one card at a time, its request and follow-ups),
`components/ai/AiCard.tsx` and `AiText.tsx` (citations as chips on the sanitized output), `core/ai/selection.ts`
and `summarize.ts`, the website menu's item through `setPageAi` in `main/oldweb/context-menu.ts`. Harness:
`apps/desktop/scripts/ai-summaries-test.mjs` (two accounts; it also checks that only the selections reached the
model) and the long-press in `apps/mobile/scripts/ai-phone-test.mjs`.

## Summarize the conversation so far

**Entry points:** the conversation header's menu ("Summarize conversation"), ⌘K ("Summarize this
conversation"), a new configurable shortcut (`summarize-conversation` in `shared/shortcuts.ts`,
default ⇧⌘S), "Summarize thread" in a thread's header, and on phones the conversation's menu
(long-press the title bar).

**Collecting the conversation** (`core/ai/history.ts`):

1. Start from what's loaded in `stores/timeline.ts`: body (latest edit), sender name, time, reply-to
   and threads (inline, as "in thread ‘Venue’"). Attachments become `[photo]` or `[file: plan.pdf]`,
   app cards `[app: Trip poll]`, and approvals and spends one line each. Redacted messages are left
   out. Agents' messages are included, since they're participants.
2. Page back to the room's start or the cap (2,000 messages by default). **Paging must not move the
   visible timeline.** The spike checks whether paging the live timeline (`paginate` → `scrollback` in
   `core/matrix/engine.ts`) shows up in `Timeline.tsx`. If it does, read with `createMessagesRequest`
   + `decryptEventIfNeeded` instead. Messages that can't be decrypted are counted and noted on the
   card ("12 messages couldn't be read").
3. Fit it to the model: tokens ≈ characters / 4. If the transcript fits in 60% of the model's window
   (from `/v1/model/info`, or a built-in table for direct APIs), use one pass. Otherwise **map-reduce**:
   chunks of about 30k tokens, up to 4 summarized in parallel, then one summary of those summaries.
   Progress shows as "Reading 1,240 messages… 3 of 5".

**Output** (`prompts/summarize.ts`): a 2–3 sentence overview, then **Decisions**, **Open questions** and
**Action items** (with who), each with citations, in the conversation's main language. It uses the names
as they appear, invents nothing and keeps links.

**Update:** when new messages arrive while the card is open, an Update button summarizes only the
messages since, together with the last summary.

## Catch me up

Opening a conversation with **30 or more new messages** (configurable: 30, 50 or 100) shows a chip
pinned under the conversation header: **"140 new messages · Catch me up · Not now"**. The timeline
has no "New messages" line today. If one is added, the chip moves to it.

- **Runs only when tapped.** Nothing is sent when the chip appears.
- **Also in:** the conversation menu and the sidebar row's menu ("Catch up": opens the conversation and
  runs it), and ⌘K ("Catch up on Trip to Rome").
- **Capture the read marker when the conversation opens.** Opening it moves your read receipt, so
  `room.getEventReadUpTo(me)` must be read *before* that, and kept while the conversation is open.
  `unreadCount` in `core/matrix/room-adapter.ts` stops at 99, so catch-up counts by itself, walking
  from the captured marker.
- **Scope:** from the marker to now, plus up to 20 earlier messages for context (marked "already read"
  in the transcript). Unread messages in threads are included.
- **Output** (`prompts/catch-up.ts`): **For you** first (messages that mention you, `mentionsMe`;
  questions to you; replies to your messages), then decisions, open questions, and the rest in brief,
  each with citations.
- **"Not now"** hides the chip until the next batch of new messages. The chip is also gone once you've
  scrolled through the new messages.

## Send to chat

"Send to chat" puts the result into the composer (the thread's composer when it summarized a
thread) so you can edit it before sending. The sent event carries
`"ai.w4.generated": { "model": "Claude Sonnet 5.5", "feature": "summary" }`. Every W4 client shows a
small "AI summary · Claude Sonnet 5.5" line on that bubble (`bubble-meta.tsx`), whether or not App AI
is on there. If you edit the text away completely, the marker drops. Citations are removed: others can't open them.

## Testing

- **Unit:** the transcript builder (attachments, threads, redactions, refs), the chunk planner, the
  read-marker capture (opened with 140 unread → the scope is 140 plus 20).
- **Desktop harness** (`apps/desktop/scripts/ai-summaries-test.mjs`, two accounts, fake LLM):
  - select text in a message, right-click, Summarize: the card streams, and a citation jumps
  - select across three messages; select on a website
  - Send to chat: the other account sees the bubble marked as AI
  - summarize a 300-message conversation through the map-reduce path (a small fake window)
  - send 140 messages from the other account, open the room: the chip shows, tap it, "For you" lists the mention
  - App AI off: no chip, no menu items
- **Phones:** long-press → Summarize; the conversation menu; the catch-up chip.
