# Plan 5: action items and dates

Find who does what, by when, and the dates people agreed on. Then turn them into a **shared
checklist app** that everyone in the room can tick, and add the dates to your calendar.

Every entry point shows only when `can("action-items")` is true
([the switch](README.md#the-app-ai-switch)).

## Entry points

- the summary and catch-up cards ([plan 2](2-summaries.md)) → **Make a checklist** (from what they
  covered; no second read of the history)
- the conversation menu and ⌘K → **Find action items and dates**
- a selection or a message's menu → **Find action items and dates** (just that text)
- the thread's header, for a thread

## Extraction

Structured output (`prompts/action-items.ts`). The shape was checked through LiteLLM with Claude Haiku
5.5 and GPT-6 Astra on 2026-12-08:

```ts
{
  items: { what: string; who: string | null; due: string | null /* ISO date or date-time */; ref: number }[];
  events: { title: string; start: string; end: string | null; allDay: boolean; location: string | null; ref: number }[];
}
```

- **Dates are relative to when they were said.** Every transcript line carries its date, and the prompt
  gives today's date and your time zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`). So "Friday"
  in a message from last Tuesday is the right Friday. When a date is unclear, `due` is null and the
  text keeps the words ("next week-ish").
- **Who:** the model returns names as they appear. The client matches them to room members
  (display names through `core/fuzzy.ts`) to get user ids. An unmatched name stays as text.
- **`ref`** points at the message it came from, so each item and event links back to it.
- zod validates the result. Items without `what` and events without a `start` are dropped.

## The card

```
Action items · from 1,240 messages
 ☑ Book the venue            Dana    Fri 12 Dec   [4]
 ☑ Send the invites          Avi     —            [9]
 ☐ Ask about parking         —       —            [15]
Dates
 Rome planning call   Thu 11 Dec 18:00–18:30   [Add to calendar ▾]   [21]
                                     [ Send as a checklist ]  [ Copy ]
```

- Before anything is sent, you can untick, edit, reassign or remove items, and set a due date.
- **Add to calendar ▾:**
  - **Calendar app:** `@w4/ai`'s `ics.ts` writes an RFC 5545 file (a UID, `TZID` or UTC, the description
    with a link back to the conversation). On desktop, `ai.openIcs` writes it to a temp file and
    `shell.openPath` opens it in the default calendar app (Calendar, Outlook), which asks before
    adding it. On phones, the share sheet (`src/bridge/files.ts`) offers Calendar.
  - **Google Calendar:** opens `calendar.google.com/calendar/render?action=TEMPLATE&…` in a W4 tab.
- **Copy** gives a plain-text list (`☐ Dana: book the venue (Fri 12 Dec)`).

## Send as a checklist: a shared app

The checklist is posted to the room as an app card (`w4.app`) that **everyone in the room can use**:
tick and untick, add an item, and change who it's for. It carries the AI marker ("AI checklist ·
Claude Sonnet 5.5"), as plan 2's Send to chat does.

**The `checklist` template** (`packages/app-kit/src/templates/checklist.ts` + `checklist-body.ts`,
alongside poll, shortlist and briefing):

- **Data:** `title`, and `items: [{ id, text, who?: { id, name }, due?, source?: eventId }]`.
- **Shared state** (the poll's pattern, like `votes[userId]`): `done[itemId] = { by, at }`,
  `added: [...]`, and `who[itemId]`.
- **Calls:** `toggle(itemId)`, `add(text)`, `assign(itemId, userId)`.
- **Looks:** each row has a checkbox, the text, an avatar for who, and the due date. "Done by Dana ·
  2 h ago" shows on hover or a tap. Tapping the source opens the message it came from. Progress
  ("3 of 7") goes on the card tile.

### Spike: a shared app without an agent

Today an app's shared state is written by **the agent that posted it**. Participants' apps send
`w4.app.call`, the agent handles it and broadcasts `w4.app.update` (`packages/agent-sdk/src/room/handle.ts`),
and every client applies the updates (`timeline-adapter.ts` → `reduceAppStates` in `core/timeline-model.ts`).
A checklist posted by a person has no agent behind it. The proposal:

- `AppCard` gets **`owner: "people"`** (in `packages/events/src/apps.ts`).
- For such a card, **each member's W4 client handles the app's calls itself.** The template exports a pure
  reducer (call → patch), and the client sends `w4.app.update` directly.
- Every client accepts updates for a `people` card **only from joined room members**, and merges them per
  item (the newest write wins, by server timestamp). So two people ticking at once can't erase each
  other's other items.
- Agents' apps are unchanged.

The spike checks what `reduceAppStates` accepts today (version numbers, senders), and whether other
templates (a person's poll) could use the same mode later.

## Testing

- **Unit:** the extraction schema (valid, partial, wrong); relative dates (said on Tuesday, "Friday"); who
  matching (exact, fuzzy, none); `ics.ts` (time zones, all-day events, escaping); the checklist reducer
  (toggle, add, assign, concurrent writes).
- **Desktop harness** (`apps/desktop/scripts/ai-actions-test.mjs`, two accounts, fake LLM):
  - Find action items and dates: the card lists items and events, and a ref jumps to its message
  - edit an item, then Send as a checklist: both accounts see the app
  - the other account ticks an item, and the first sees "Done by …"; both tick different items at once and both stay ticked
  - Add to calendar writes a valid `.ics` (checked on disk, without opening Calendar)
  - App AI off: no entry points, while a checklist already in the room still works (it's an app now, not AI)
- **Phones:** tick the same checklist from iPhone and Android; share the `.ics`.
