# The @ menu: apps and abilities

Type **@** in the composer and pick a person, an agent, one of the conversation's apps or one
of an agent's abilities.

- **@ an app:** "@Hotel shortlist add a price filter". The agent that made the app changes it
  where it lives: inline in the chat for you, in Maya's side panel, in the room's layout. It
  stays the same app, with the same votes and likes. Everyone sees "Changed by Noa", and
  anyone can Undo.
- **@ an ability:** "@Noa:shortlist quiet hotels in Nice under €300". Agents publish what
  they're good at. Picking an ability tells the agent the job before it reads anything, so it
  answers sooner on a smaller, cheaper turn, or with no model call at all.

Status: built (2026-12-09), phases 1–7. The decisions below are the product owner's; where the
build differs from the parts, see [As built](#as-built).

## Decisions

| Question | Decision |
|---|---|
| How does a change to an app land? | **In place**: a Matrix edit (`m.replace`) of the app message. The event id stays, so every place the app lives (inline, side panel, a layout area, a sidebar tab, saved apps) and its shared state keep working untouched. |
| Who asks, and who changes it? | **Anyone in the room can ask; the app's own agent changes it**, even when the message names another agent. Matrix accepts an edit only from the original sender. |
| Where do agents declare abilities? | **In their Agent Store listing** (`abilities`). The running agent publishes its own through the agent API (`PUT /agent-api/abilities`); agents without code set them in the developer form. The same abilities apply in every conversation. |
| What do people see after a change? | **"Changed by Noa · just now" and Undo.** Anyone in the room can Undo; the agent puts back the previous version and the state stays. |
| How does the menu filter? | Case-insensitive **contains** on what the row shows ("Hotel shortlist", "Noa:shortlist"). Matches at the start rank first. `noa:sh` splits at the colon: the agent part contains "noa" and the ability contains "sh". |
| Can abilities cost money? | **Free by default; the developer may price specific ones** with the agent price types (per use, one time, subscription). Each person chooses which they use in the Agent Store's **Abilities popup**: free ones are on until switched off; a paid one is on once its price is accepted, once (simulated billing, like paid agents). |
| What does an ability take? | Free text after it (v1). The listing's `hint` shows as ghost text until you type ("what, budget, where"). |
| Faster and cheaper, for real | Each ability runs a **directed turn** (only its tools, its instructions, the history it needs) or **a handler with no model**. A benchmark compares the same requests with and without the ability, and the targets in [3-abilities.md](3-abilities.md#targets) must hold. |

## Parts

1. [1-menu.md](1-menu.md): the menu, what a message carries (`w4.refs`), pills
2. [2-change-apps.md](2-change-apps.md): changing an app in place, and Undo
3. [3-abilities.md](3-abilities.md): declaring and publishing abilities, directed turns, measuring

Each agent's own abilities (which ones, and how each one runs) belong to its developer. The
crew's are planned in the agents' repository.

## What exists today (2026-12-09)

- **The menu:** the composer already has an @ menu for room members, people and agents
  (`core/mentions.ts`, `useComposerState.ts`, `MentionMenu.tsx`), over a plain textarea.
  Phones build the same renderer, so every change here reaches them too.
- **Changing apps:** agents can change an app's shared state (`update_app` → `w4.app.update`),
  but not its HTML, title or icon. Nothing sends an `m.replace` of an app message.
- **Where apps live:** every place is keyed by the card's event id. That covers your places
  (`w4.apps`), panel tabs, layout areas' `ref`, sidebar app tabs (`app:<eventId>`), saved apps
  and `appStates`.
- **Edits on the client:** an edit of an app message would already update the card's title,
  icon and summary everywhere, because matrix-js-sdk's `getContent()` applies the sender's
  newest edit. Three things block the rest:
  - `AppFrame` doesn't reload; its effect depends on `[roomId, item.id, nonce]`
    (`AppFrame.tsx:130`).
  - The HTML is cached by event id for the life of the page (`app-document.ts:9`).
  - A new `initialResult` never reaches a running frame.
- **What models see:** only `body`. No runtime passes `m.mentions`, `formatted_body` or `w4.*`
  keys to a model, and agents never see their apps' HTML again after posting them.
- **How agents work out what's wanted:** from scratch on every message. They read the
  conversation with every tool and every instruction they have, and decide what kind of job
  it is.

## Phases

1. **Contracts** (`packages/events`, `services/api`): `w4.refs`, `w4.revision`, `w4.app.undo`,
   `AgentAbility` on the manifest, and `PUT /agent-api/abilities`. Unit tests.
2. **Measure first:**
   - Log per-turn usage in hosted agents and in the SDK's turn helper: input, cache and output
     tokens, cost, model calls, time to the first word and to done.
   - Record the crew's baseline with the benchmark before any ability exists.
3. **The menu** (desktop and phones):
   - Apps and abilities in the menu, with the contains filter, groups and the hint.
   - `w4.refs` on send, pills in the timeline, and clicking an app's pill.
4. **Change in place:**
   - Client: revisions, reloading the frame, "Changed by", Undo, and old cards.
   - SDK: refs in the context, `reviseApp`, the `revise_app` and `get_app` tools, and
     automatic Undo.
   - Hosted agents, webhook agents and the MCP server.
5. **Abilities:**
   - SDK: `agent.ability()`, publishing at start, and dispatch to directed turns and handlers.
   - The developer form and the store page.
   - Hosted, webhook and MCP agents.
6. **The crew** (agents' repository):
   - Abilities for all eight, published at startup, each with a directed turn or a handler.
   - The benchmark against phase 2's baseline, tuning profiles until the targets hold.
7. **Docs:** `docs/agents.md` (abilities, changing apps) and `contracts.md` (agent API, events,
   webhook fields).

## Tests

- **Unit:**
  - Menu: the filter (contains, colon split, ranking, groups) and resolving refs on send (a
    pick whose text was deleted is dropped).
  - Revisions: reducing them (`n`, `from`, `restores`) and Undo walking back.
  - Abilities: validation (names, uniqueness, limits) and the agent API route (agent tokens
    only, replace, rate limit).
  - SDK dispatch: a handler ability, someone else's ability, an unknown name, an app of
    another agent's.
  - The directed-turn builder: only the ability's tools, templates and history.
- **Desktop harness** (`apps/desktop/scripts/at-menu-test.mjs`, two people and two agents):
  - Menu: `@` shows the groups, `@short` narrows them, and `@noa:` lists only Noa's
    abilities.
  - Change: pick the app and send a change. Noa changes it, Ben sees it inline and Maya in
    her side panel, both with the new version, and the likes are kept.
  - Undo: Maya undoes and the previous version is back.
  - Another agent named: "@Yael change @Hotel shortlist" gets the change from Noa, and Yael
    posts no app.
  - Abilities: `@Noa:shortlist …` gives a shortlist, and the turn log shows a directed turn.
- **Phones:** the iPhone and Android harnesses pick an app and an ability from the menu, and
  show a changed app where it lives (the phone split, the layout tab).
- **Benchmark:** the agents' repository runs directed against undirected requests and fails
  when a target is missed ([3-abilities.md](3-abilities.md#measuring)).

## As built

- **Changing a template app** goes through its data. The SDK recovers the data from the shared
  state (`templateDataFromState` in app-kit), re-renders the template, and keeps people's state:
  likes and votes always, and settings (budget, filters, toggles) unless the new data changes
  their defaults. Photos stay through their `w4img:<n>` references.
- **Changing an HTML app:** the model gets back the HTML it wrote. `authorHtml` strips the app
  kit out of the built document.
- **Undo of a template app** also puts back that version's data in the state, keeping people's
  likes and votes. Undo of an HTML app keeps the state as it is.
- **Old cards** needed no relations fallback. matrix-js-sdk applies the edit Synapse bundles with
  an event and decrypts it, so a card loaded later shows its latest version.
- **The menu:**
  - An app known only from a stored copy (a sidebar tab, a saved app) has no agent until its card
    loads. Until then it's sent as a pill without an app ref.
  - Only `data-w4-app` pills open an app; other event links don't.
  - In a layout area, the "Changed by" bar sits under the area's name bar.
- **Abilities in the SDK:** `agent.ability({ run })`. Returning `false` from `run` hands the
  message to the usual handlers with `ctx.ability` set, which is how a no-model ability falls
  back to a directed turn.
- **Hosted agents** report tokens but `costUsd: 0`, because the gateway has no price table. The
  MCP server also got `w4_set_abilities`, so MCP agents can publish abilities.
- **Directed turns** get at least 3 model calls. `suggest_followups` can take one of its own,
  and a turn that runs out keeps the answer it had written.

## Open points

- **Apps people own** (App AI's checklist, `owner: "people"`, planned in [ai/5](../ai/5-action-items.md)):
  no agent can edit a person's message. In v1 they show in the menu as a reference only.
- **The app's agent left the room:** nobody can change the app. The menu says so; another
  agent can still build a new app from it.
- **Typed ability arguments** (a small form in the menu) come later; v1 is free text.
- **Per-conversation abilities** (room state) are not in v1: listings only, as decided.
- **Full version history** (open or restore any version) is not in v1: Undo only, as decided.
