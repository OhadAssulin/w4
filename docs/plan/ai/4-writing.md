# Plan 4: writing help (Rewrite and Draft a reply)

Help with what *you* write: rewrite a draft before you send it, or get a reply drafted for you.
**Nothing is ever sent by itself.** A result lands in the composer, and you send it as usual.

Every entry point shows only when `can("rewrite")` or `can("draft-reply")` is true
([the switch](README.md#the-app-ai-switch)).

## Rewrite

**Entry points:**
- a ✦ button in the composer, shown once there's text (`ComposerField.tsx`, beside the send arrow)
- right-click in the composer → **Rewrite ▸**
- a configurable shortcut (`rewrite` in `shared/shortcuts.ts`, default ⌘J)
- on phones, the ✦ button

**Options:**

| Option | |
|---|---|
| Fix spelling and grammar | changes as little as possible |
| Shorter | |
| Clearer | |
| Friendlier | |
| More formal | |
| Translate to ▸ | your "Also read" languages, English, the last ones used, Other… |
| Make it… | a short instruction of your own ("sound less annoyed", "add that I'll be 10 minutes late") |

- It applies to the **selection in the field** (`selectionStart` / `selectionEnd`), or to the whole draft.
  It works while editing a sent message too.
- **Only your draft is sent**, plus whether this is a one-to-one conversation or a group (for the right
  tone). No conversation history.
- **Preview before it's used.** A strip above the composer streams the new text, with **Use**,
  **Try again** and **Discard**. Use replaces the text (or the selection), and an **Undo** chip stays for
  10 seconds. Setting a textarea's value from code breaks the native ⌘Z, so the original is kept in state.
- **Mentions survive.** The composer keeps picked mentions in `picked.current` (`useComposerState.ts`).
  The prompt keeps every `@Name` as written. After a rewrite, the mentions whose `@Name` is still there stay
  picked. If one disappeared, the strip says "Dropped @Dana. Keep the original?"
- It keeps links, code, emoji and markdown. It stays in the same language unless you chose Translate.
- `prompts/rewrite.ts` returns only the new text, with no "Here's your rewrite:" preamble. The adapter
  strips quotes that wrap the whole reply.

## Draft a reply

**Entry points:**
- a message's menu (hover ⋯, right-click, long-press) → **Draft a reply**, which also sets "replying to" that message
- the composer's ✦ while it's **empty** → **Suggest replies** (to the latest messages)
- the same ✦ → **Write it for me…** with an instruction ("say yes but ask to move it to 5pm")

**What you get:** three short options with different intents (e.g. yes, not now, a question), as chips
above the composer, styled like `SuggestionChips.tsx`. Tapping one puts it in the composer. You edit
it and send it yourself. "Write it for me…" gives one draft, straight into the preview strip.

- **Structured output** (`prompts/draft-reply.ts`): `{ options: [{ label, text }] }`. The label is the
  chip (2–4 words), and the text is the reply.
- **Context:** the last 30 messages (or the thread), the message replied to, and **10 of your own recent
  messages in this room as examples of your tone** (length, emoji, formality). It replies in the
  conversation's language.
- **Mentions:** when a reply addresses someone in a group as `@Name`, it's matched to a room member
  (`core/mentions.ts`, `insertMention`), so it becomes a real mention when you send it.
- **No automatic suggestions** (product decision): drafts appear only when you ask.
- Chips disappear when you type, send, or switch conversations.

## Testing

- **Unit:** mention survival (kept, dropped, renamed); the selection-only rewrite splice; parsing reply
  options; stripping wrapping quotes.
- **Desktop harness** (`apps/desktop/scripts/ai-writing-test.mjs`, fake LLM):
  - type a draft with `@Dana`, ⌘J → Shorter: the preview strip streams; Use; Undo restores it
  - the fake server drops `@Dana`: the warning shows
  - select half the draft → Friendlier: only that half changes
  - Translate to Hebrew: the result is right to left in the field
  - a message's menu → Draft a reply: three chips, and tapping one fills the composer and sets reply-to
  - an empty composer → Suggest replies; Write it for me…
  - nothing is sent in any of these until Enter
- **Phones:** ✦ → Rewrite; long-press → Draft a reply.
