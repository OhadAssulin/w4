# Room layouts: split a conversation into areas

A conversation can be laid out as a set of areas, each showing a chat, a website
or an app an agent made, in any mix (two chats and a website, three apps…).
Everyone in the room sees the same layout. Only people (and agents) with edit
permission change it: the room's creator by default, who can give it to others.

Status: built (2026-12-05), all six phases; the decisions below are the product owner's.
Tests: `apps/desktop/scripts/room-layout-test.mjs` (two people and an agent),
`apps/mobile/scripts/layout-phone-test.mjs [iphone|android]`,
`apps/mobile/scripts/layout-devices-test.mjs` (one room's layout on the Mac, the iPhone and
Android), `apps/desktop/scripts/layout-agent-test.mjs` (Noa arranges a layout when asked), unit tests in
`packages/events/test/layout.test.ts`, `packages/agent-sdk/test/layout.test.ts` and
`apps/desktop/src/renderer/src/core/__tests__/room-layout.test.ts`.

## Decisions

| Question | Decision |
|---|---|
| What is a second (third…) chat area? | A **topic in this room**: a named thread ("Budget", "Venue"). Everyone in the room is in it, encrypted like the rest; built on W4's threads. |
| What does a website area do for viewers? | **Follow along** (co-browsing): editors navigate it; everyone's view of that area moves to the same page. Others can't navigate it. Each person loads it in their own browser session (their own logins). |
| The personal side panel, once a room has a layout? | **The layout replaces it** in that room. Rooms without a layout work as today. "Open in the side panel" becomes "Add to the layout" for editors. |
| Dragging the divider between areas? | **Only your view changes.** Editors set the starting sizes for everyone; anyone resizes for themselves without changing the room's layout. |
| Who can edit? | The creator by default; they grant (and revoke) it for any person or agent in the room. |

## Data model (packages/events/src/layout.ts)

Matrix room state is not end-to-end encrypted, but it is the only place the
homeserver enforces permissions. So the layout's **structure** is state (who may
change it is enforced by Synapse), and anything that could be private (website
addresses, topic names, navigation) is in **encrypted events** the structure
points to.

```ts
// State event w4.layout (state_key ""): the structure, nothing private.
Layout = { version: 1, root: Node }
Node   = { type: "split"; dir: "row" | "column"; sizes: number[]; children: Node[] }   // sizes: fractions, sum 1
       | { type: "area"; id: string; kind: "chat" | "website" | "app"; ref?: string }
// kind "chat":    ref = thread root event id of a topic; no ref = the main conversation
// kind "app":     ref = the app card's event id (the agent's MCP app, state already shared)
// kind "website": ref = the event id of its encrypted w4.layout.site event (below)

// Encrypted message events (in the timeline, E2EE):
w4.layout.site  = { area: string; url: string; title?: string }          // where a website area starts
w4.layout.nav   = { area: string; url: string }                          // an editor navigated it (follow along)
// A topic is a thread root message with { "w4.topic": { title } } in its content.
```

Limits: at most 6 areas, nesting depth 3, at most 3 website areas (each is a
native web view). Validation is pure and unit tested (tree ops: split an area,
remove one, normalise sizes, replace a component).

Clients accept `w4.layout.site` / `w4.layout.nav` only from senders whose power
level allows editing the layout at that point (the server enforces who can send
`w4.layout`; clients check the same rule for the encrypted parts).

## Permissions (Matrix power levels)

- New rooms: `events["w4.layout"] = 25` in the room's power levels (W4_STATE_PL in
  core/matrix/rooms-admin.ts). 25 is below moderator (50), so editing the layout
  doesn't also let someone remove members or messages.
- The creator has 100. Granting = setting that person's or agent's level to 25
  (keeping anything higher); revoking = back to 0. Only someone who can change
  power levels (the creator, admins) can grant.
- Existing rooms have no `w4.layout` entry (the default 50 applies): the first time
  an admin opens "Edit layout", W4 adds the entry.
- Agents: same rule, by their Matrix id. The Synapse agent policy module (agent
  invites) is unaffected.

UI: in the room's members list, "Can edit the layout" on each person and agent
(admins only); the header shows who can edit ("Layout by Alex · 2 editors").

## Desktop

- Header: **Edit layout** (editors only; others see the layout and, on hover,
  "Only Alex and Dana can change the layout").
- Edit mode: each area gets a bar with Split right, Split down, Change (Main
  chat / a topic or "New topic…" / a website address / one of the room's apps)
  and Remove; drag dividers for the starting sizes; **Done** publishes (one
  `w4.layout` state event, plus `w4.layout.site` for new website areas),
  **Cancel** discards.
- View mode: areas render with existing pieces: the conversation (timeline and
  composer), a topic (the thread view, full height), an app (AppFrame, shared
  state), a website (a native web view bound to the area's rect, like Old Web
  tabs but owned by the room, not the sidebar).
- Website areas, follow along: editors get the address bar and navigate;
  each navigation sends `w4.layout.nav`; everyone else's view of that area loads
  it. For viewers navigation in that view is blocked (desktop `will-navigate`,
  phone `shouldOverrideUrlLoading` / `decidePolicyFor`) and links offer "Open in
  your own tab". A "Following Alex" badge shows whose lead it is.
- Sizes: dragging a divider saves sizes for you only (localStorage, per room and
  layout version); "Reset sizes" goes back to the room's.
- With a layout, the personal side panel is gone in that room: apps not in the
  layout stay as cards in the chat and open full screen; editors get "Add to the
  layout" on a card (and an agent's new app can be offered there).

## iPhone and Android

One area at a time: the areas become tabs along the top (swipe between them), in
layout order. Editing on a phone is a simple list (add, change, remove, reorder);
splitting is desktop-only. Website areas use the WebTabs plugin with navigation
locked for viewers.

## Agents (SDK and crew)

- `ctx.room.layout` (the parsed layout) and `ctx.room.canEditLayout`.
- `agent.layout.addArea(roomId, { kind, ref, at })`, `removeArea`, `setLayout`:
  refused locally when the agent lacks the permission (the server refuses too).
- Crew: when granted, agents can place what they make ("I put the shortlist next
  to the chat"); without it they keep posting app cards as today.

## Phases

1. Model and permissions: `w4.layout` schema and tree ops (unit tests), power
   level entry in new rooms (and on first edit in old ones), grant / revoke in the
   members list.
2. Desktop view and edit mode with chat and app areas; local sizes; "Add to the
   layout"; the personal side panel off in rooms with a layout.
3. Topics: chat areas on named threads (create, pick, rename).
4. Website areas with follow along (`w4.layout.site` / `w4.layout.nav`, navigation
   locked for viewers, "Following …").
5. Phones (tabs; the simple editor).
6. Agents: SDK API, crew behaviour, the gateway's fake core.

## Tests

- Unit: tree ops and validation; who may edit (power levels); accepting
  `w4.layout.nav` only from editors; local sizes keyed to the layout version.
- Harness, two people (duo) and an agent: the creator splits a room (chat + app +
  website), the other person sees it and can't edit it; the creator grants them,
  they edit it; a topic area; an editor navigates the website and the other view
  follows; revoke; an agent with permission adds its app to the layout; the same
  room on the iPhone and Android harnesses shows the areas as tabs.

## As built (where it differs from, or adds to, the plan)

- Split sizes are whole thousandths (Matrix events allow integers only).
- No separate w4.layout.nav: an editor's navigation is a new w4.layout.site, and the
  area's ref moves to it (a state change everyone follows; late joiners load the
  current page, not a replay of moves).
- A topic starts with a notice ("Topic: Budget"), so agents don't answer it.
- Room version 12 creators count as editors without being listed (they're not in
  the power levels); `creatorsOf()` reads them from the create event.
- One-to-one chats are now created with Matrix's private preset, like groups: only
  whoever started one may edit its layout until they let the other side (the
  "trusted" preset made the other side, an agent too, an admin). Chats started
  before keep that: both sides can edit there.
- People who join later can't decrypt the page events from before they joined:
  the editor who last shared a website page shares it again when someone joins.
- Two editors at once: Done asks before replacing a layout someone else changed
  while you were editing.
- Website areas on phones are WebTabs pages (ids from 1,000,000) placed one at a
  time; the native plugins lock them for viewers.
- Apps not in the layout stay inline in the chat (no full-screen view); one that
  is in the layout shows there as "In the layout", so it isn't drawn twice.
- "Reset sizes" is in the header (an area's corner may be under a native page);
  people who can't edit see who can on hover of the layout mark there.
- Agents: the API is on the room handle (`ctx.layout()`, `ctx.addToLayout()`,
  `ctx.setLayout()`, `ctx.removeFromLayout()`, `sendApp(…, { inLayout: true })`), and
  the crew asks for `inLayout` on every app it makes.
- Agents arrange a layout when asked: `ctx.describeLayout()`, `addWebsite`,
  `navigateWebsite`, `addTopic`, `placeInLayout` (beside an area, a direction,
  starting a layout), `showInArea`, `setAreaHeader`, `clearLayout`. The same as model
  tools, defined once (`layoutTools()` in the SDK) and served by the crew, the
  gateway's hosted agents and the W4 MCP server (`w4_get_layout`, …).
- Headers: the conversation has no title bar; a website's header is its address bar
  (or "Following …"), with no name bar above it; topics and apps keep their name bar.
  An editor hides any of them for everyone (`header: false` on the area; "Hide the
  header of …" while editing; on phones, for websites).

## Open points

- Scroll position in followed websites (v1: navigation only).
- What a viewer sees when an app area's agent leaves the room (today: "This app is
  further back in the conversation").
- Undo for editors (v1: Cancel before Done; the previous layout is in the room's
  state history).
