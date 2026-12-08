# Plan 3: Translate and Explain

Read what others wrote: translate a message into your language, under its bubble, or explain a
term, code or a quote in the context of the conversation. Both run **only when you ask**.

Every entry point shows only when `can("translate")` or `can("explain")` is true
([the switch](README.md#the-app-ai-switch)).

## Your language

Settings → AI → **Your language** (it starts as the system's, `navigator.language`) and **Also read**
(other languages you read, e.g. Hebrew). Translate's target and Explain's answers are in your language.

`@w4/ai`'s `lang.ts` tells a text's script locally, with no model call: Hebrew, Arabic, Cyrillic,
Greek, CJK, Thai, Devanagari and so on. It only orders menus:

- When a message's script isn't one of your languages, **Translate** moves to the top of its menu.
- Latin script can't be told apart this way (English, Spanish, French…). Translate stays in the menu,
  just not first.
- When the text is already in your language, the target becomes your first "Also read" language, or
  English. So Hebrew ↔ English works both ways.

## Translate

| Where | Shows | Platform |
|---|---|---|
| A message: hover ⋯, right-click, long-press sheet → **Translate** | **under the bubble**, only for you | all three |
| A selection in messages or on a website → **Translate** | the AI card at the selection | desktop |
| Your draft, before sending | in Rewrite ([plan 4](4-writing.md)) | all three |

**Under the bubble:**

```
┌───────────────────────────────────┐
│ נפגשים ביום שישי ב-10 ליד המוזיאון │
└───────────────────────────────────┘
  Meeting on Friday at 10 by the museum
  Translated from Hebrew · Hide
```

- It's a muted block under the original. The original stays in the bubble. "Hide" removes the
  translation; Translate again brings it back from memory.
- **Structured output:** `{ from: "Hebrew", text }` (`prompts/translate.ts`), so the "Translated
  from" line comes from the model and isn't a guess.
- It **keeps** mentions, links, code, emoji and markdown as they are, and keeps names untranslated.
- **Cache:** per event id, latest edit and target language, in memory only. When the message is edited,
  the translation shows "Message edited · Translate again".
- **Caps:** 20k characters per message. Longer messages are translated in parts and joined.
- **No auto-translate** (product decision). There's no per-conversation switch; each translation is a tap.

## Explain

| Where | Platform |
|---|---|
| A selection in a message or on a website → **Explain** | desktop |
| A message's menu → **Explain** (the whole message) | all three |

- **Order in the menu:** for short selections (≤ 300 characters), Explain comes before Summarize; for
  longer ones, after.
- **Context makes it useful.** "The Q4 freeze" means what it means in *this* room:
  - in a message: the selection, who wrote it, and the **15 messages before it**
  - on a website: the selection, the page title and URL, and **the paragraph around it**. Main reads that
    with `executeJavaScriptInIsolatedWorld` (the closest block element's `innerText`, capped at 2k
    characters), so the page's own scripts never see the request.
- **Output** (`prompts/explain.ts`): 2–4 sentences in your language. A term gets what it means here and in
  general. Code gets what it does. A quote gets who and what it refers to, when the context says. When the
  context doesn't explain it, the answer says so rather than guessing.
- In the AI card, so **follow-ups** work ("And what did Dana mean by it?").

## Testing

- **Unit:** `lang.ts` (scripts, mixed text, emoji only); choosing the target (Hebrew to English, English to
  Hebrew with "Also read: Hebrew"); the translation cache and edits.
- **Desktop harness** (`apps/desktop/scripts/ai-translate-test.mjs`, two accounts, fake LLM):
  - the other account sends Hebrew: Translate is first in its menu, and the translation shows under the bubble
  - Hide, then Translate again (no second request: the fake server counts them)
  - edit the message: "Translate again"
  - select a word, Explain: the request includes the 15 earlier messages
  - Explain on a website selection: the request includes the paragraph
- **Phones:** long-press → Translate and → Explain.
