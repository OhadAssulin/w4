# Part 2: changing an app where it lives

"@Hotel shortlist add a price filter". The app's agent edits its own app message. Each
person's copy changes wherever they put it, and the shared state stays.

## The flow

1. Ben sends the message with `w4.refs.apps` (part 1). The app's agent, Noa, is in
   `m.mentions`.
2. Noa's SDK resolves the ref, and its context has the app in full:
   - the latest card;
   - its HTML (or its template and data);
   - its state and version;
   - its revision.
3. The model calls `revise_app`. The SDK sends an `m.replace` of the app message.
4. Every client rebuilds that app's frame with the new HTML and pushes the current state into
   it, wherever it lives. Nobody's places, tabs or layout move.
5. Noa replies in one line, with a pill to the app: "Added a price filter to
   [Hotel shortlist]."

**Another agent named in the message:** "@Yael change @Hotel shortlist" also mentions Noa,
who makes the change. Yael gets the app as read-only context with the rule "Noa made this app
and was asked too; leave the change to Noa". She answers anything else in the message, or
says nothing.

**Without @:** "make the shortlist cheaper" works as today. Agents see their apps under
`<open_apps>`, and the new `get_app` tool reads one app's HTML when needed.

## The edit

```jsonc
// m.room.message (encrypted), sent by the app's own agent
{
  "msgtype": "w4.app",
  "body": "* Hotel shortlist (changed)",
  "m.new_content": {
    "msgtype": "w4.app",
    "body": "Hotel shortlist: 5 hotels by the sea (open in W4 to use this app)",
    "w4.app": { "instanceId": "app_x1y2z3", "title": "Hotel shortlist", "…": "the whole new card" },
    "w4.agent": true,
    "w4.revision": { "n": 2, "from": 1, "by": "@ben:w4.local", "note": "Added a price filter" }
  },
  "m.relates_to": { "rel_type": "m.replace", "event_id": "$app" }
}
```

- **What can change:** the HTML (or the template and its data), title, summary, icon, CSP
  domains and tool input.
- **What stays:**
  - `instanceId`, the resource `uri` and `displayMode`, so the app doesn't move for anyone who
    never moved it;
  - `w4.replaces`, if the original had it;
  - the owner.
- **The top level** carries only a short fallback `body`. The whole card is in
  `m.new_content`, under the same 46 KB inline budget. Bigger HTML is uploaded as encrypted
  media, as when posting (`handle.ts:244-258`).
- **`w4.revision`** (schema `AppRevision` in `packages/events/src/apps.ts`):
  - `n` counts changes (the original is 0).
  - `from` is the version this one was based on.
  - `restores` is set when Undo put back version `restores`.
  - `by` is who asked, and `note` is one line on what changed.
- **State:** it keeps its version counter. When the new HTML needs a different shape,
  `revise_app` takes `state: { patch }` or `{ replace }`, and the SDK sends a `w4.app.update`
  right after the edit.
- **Who may edit:** matrix-js-sdk accepts edits only from the original sender
  (`Relations.getLastReplacement`), so only the app's agent can change it. The SDK refuses
  apps it didn't post, as `update_app` does.

## Client

- **`timeline-adapter.ts`:** `AppItem` gains `revision`. It holds `n`, `from`, `restores`,
  `by`, `note`, and the edit's id and time (`ev.replacingEvent()`). The edit event itself stays
  hidden (line 194).
- **`AppFrame.tsx`:** the host is rebuilt when `item.revision?.editId` changes, by adding it
  to the effect's dependencies. The new frame gets the new card's tool input and CSP. Then the
  latest state is pushed: a new `AppHost` starts at version -1, so that state reaches it.
- **`app-document.ts`:** the HTML cache key becomes `appEventId#editId`, so a revision never
  serves the old HTML.
- **"Changed by Noa · 2 min ago":** shown where the app's name is, in the `InlineApp` header,
  the panel tab and its menu (`AppMenu.tsx`), a layout area's header and an app tab's header.
  The menu shows the note and who asked ("for Ben: Added a price filter"), with **Undo**.
- **Stored copies:** the title and icon in `SidebarApp` and saved apps are refreshed from the
  live card when they differ.
- **Old cards:** an app shown from the layout or a sidebar tab may come from pagination or
  `/context`, not the live timeline. Matrix bundles the latest edit with the original
  (`unsigned["m.relations"]["m.replace"]`), and matrix-js-sdk applies it once it's decrypted.
  - **Spike first:** check this on our Synapse in an encrypted room.
  - **Fallback:** fetch `/relations/<id>/m.replace?dir=b&limit=1` when an app is shown outside
    the live timeline.

## Undo

- **Who:** anyone in the room. Undo sends `w4.app.undo { appEventId, agent, revision, requestId }`
  (encrypted, hidden from the timeline like `w4.convert.request`).
- **While waiting:** a line shows "Noa is putting back the previous version…" for up to a
  minute.
- **The agent's SDK handles it itself, with no model:**
  - It ignores the request unless the app is its own and `revision` is still the current one
    (someone may have changed it again).
  - It takes the content of version `from`: the original message for 0, else that
    revision's edit from `/relations`.
  - It sends that content as a new edit:
    `{ n: n + 1, from: <that version's from>, restores: <from>, by: <who asked>, note: "Put back the version before \"Added a price filter\"" }`.
    The state is kept.
- **Undo again** walks further back. The original, or a restore of it, has no `from`, so it
  shows no Undo. There's no Redo in v1: ask the agent.

## Agents (SDK, hosted, webhook, MCP)

- **`MessageContext.refs`:**
  - `apps: RefApp[]`, where each holds `{ eventId, title, agent, mine, card, revision, state, version, html? }`.
    `html` is loaded (inline, or from media) only for the agent's own apps.
  - Apps of other agents carry their state, read from the room's `w4.app.update` events by
    that app's agent. The store's scan (`apps/store.ts:121-126`) is generalised to read any
    app without owning it.
- **`RoomHandle`:**
  - `reviseApp(appEventId, change)` builds the new card from the latest one and sends the
    edit.
  - `appRevisions(appEventId)` lists the edits, for Undo and for `get_app`.
- **Undo:** `agent.onAppUndo` is built in and on by default (`dispatch/app-undo.ts`).
- **Model tools,** defined once in the SDK like `layoutTools()`:
  - `revise_app`: html, template and data, title, summary, icon, state, note;
  - `get_app`: one of my apps, with its HTML, state and revision.

  Both come with a short `APP_REVISION_GUIDE`: change an app in place and never post a new
  one for it; keep its state unless the shape must change; reply in one line about what
  changed; leave other agents' apps to them.
- **Hosted agents** (`services/agent-gateway/src/runtime/tools.ts`, `context.ts`): the tools,
  and referenced apps in the context as `<referenced_apps>`.
- **Webhook agents:**
  - The payload gains `refs`, with HTML for the agent's own apps.
  - The response gains `revisions: [{ appEventId, html?, template?, data?, title?, summary?, icon?, state?, note }]`
    (`webhook/protocol.ts`, `runtime.ts` `apply()`).
- **MCP server:** `w4_get_app` and `w4_revise_app`. `w4_read_conversation` shows refs.
