# Part 1: the @ menu

One menu, three groups, filtered as you type. It grows out of today's mention menu
(`core/mentions.ts`, `components/conversation/useComposerState.ts`, `MentionMenu.tsx`) instead
of adding a second picker. Both the conversation's composer and a thread's use it, and phones
get it through the shared renderer.

## What it lists

```
@sh
 People and agents
   👤 Shira Cohen
 Apps
   ▦ Hotel shortlist            by Noa · in your side panel
   ▦ Shared shopping list       by Yael · inline
 Abilities
   🧭 Noa:shortlist             Shortlist 3–5 options with a pick
   🛒 Shira:find                Find the right product within budget
```

- **People and agents:** joined and invited members, as today.
- **Apps:** this room's apps. Several sources are merged and de-duplicated by event id:
  - the loaded timeline (`appsOf`, `core/layout/layout-names.ts:19`);
  - the layout's app areas, your panel tabs, and your sidebar app tabs and saved apps for this
    room, using their stored title and icon until the card loads.

  Newest first. Each row shows who made it and where it lives for you (inline, your side
  panel, the layout). If its agent has left, the row says "Noa left · can't be changed", and
  you can still pick it as a reference.
- **Abilities:** the abilities of each agent joined to the room, read from its listing
  (`AgentRecord.abilities`).
  - Listings come from the catalog store (`stores/agents.ts`). Agents not in your catalog
    (someone else's private agent) are fetched once by mxid (`api.agentByMxid`) and cached.
  - A listing is refetched when its agent joins the room, and at most every 10 minutes while
    the room is open, so newly published abilities appear.
  - The label is the agent's name in this room (the name its owner gave it), a colon, and the
    ability's name.

## Filtering

- **Trigger:** `activeMention` (`core/mentions.ts:22`) also accepts `:` and up to 48
  characters: `/(^|\s)@([\p{L}\p{N}_.:-]{0,48})$/u`.
- **Contains:** each row's label must contain the query, case-insensitively with accents
  folded. Members match on their name or label (as today), apps on their title, abilities on
  "Agent:ability".
- **The colon:** a query with a `:` lists abilities only. The part before it must be contained
  in the agent's name, and the part after it in the ability's name. So `noa:` lists all of
  Noa's abilities and `:sum` finds every summary ability in the room.
- **Ranking within a group:** the label starts with the query, then a word in it starts with
  the query, then it contains it anywhere. Ties keep each group's order: members as today,
  apps newest first, abilities by agent and then listing order.
- **How many:** with nothing typed, up to 4 people and agents, 3 apps and 3 abilities. With a
  query, up to 8 rows, grouped in that order.
- **Keyboard:** ↑/↓ moves through all groups, Enter or Tab picks, Esc closes
  (`mentionMenuKey`).

## Picking

- **A person or agent:** `@Name `, as today.
- **An app:** `@Hotel shortlist `.
- **An ability:** `@Noa:shortlist `. Then the ability's `hint` shows as ghost text after the
  caret ("what, budget, where") until you type.
- **One ability per message.** Once a message has one, the menu stops offering abilities.
- **Picked refs only.** Picks are kept as today's `picked` candidates, and what's sent is
  worked out from them, not by parsing the text: a pick whose text you deleted is dropped
  (`resolveMentions`, generalised to `resolveRefs`).
- **A hint for apps.** Picking an app whose agent isn't otherwise addressed shows a line above
  the field: "Noa made Hotel shortlist and will change it".

## What a message carries

```jsonc
{
  "msgtype": "m.text",
  "body": "@Noa:shortlist @Hotel shortlist add three more by the sea",
  "format": "org.matrix.custom.html",
  "formatted_body": "<a href=\"https://matrix.to/#/@agent-noa:w4.local\" data-w4-ability=\"shortlist\">Noa:shortlist</a> <a href=\"https://matrix.to/#/!room:w4.local/$app\">Hotel shortlist</a> add three more by the sea",
  "m.mentions": { "user_ids": ["@agent-noa:w4.local"] },
  "w4.refs": {
    "apps": [{ "eventId": "$app", "title": "Hotel shortlist", "agent": "@agent-noa:w4.local" }],
    "ability": { "agent": "@agent-noa:w4.local", "name": "shortlist" }
  }
}
```

- **`m.mentions`** gets the agent of each referenced app and of the ability. Agents respond
  under today's rules (`packages/agent-sdk/src/respond.ts:51-55`), groups included, so naming
  an app always reaches its maker.
- **`w4.refs`** is the source of truth for agents. The schema goes in `packages/events`
  (`MessageRefs`, key `W4.REFS_KEY`): at most 8 apps and one ability.
- **Fallbacks:** an app is a standard Matrix event permalink, and an ability is a user link to
  its agent. Other Matrix clients show the text and links.
- **Two fixes on the way:**
  - Markdown today replaces `formatted_body` and drops the pills (`core/matrix/messages.ts:21`).
    Pills go back in after rendering markdown.
  - Edits drop mentions (`editText`, `messages.ts:69-77`). They keep `m.mentions` and
    `w4.refs`. Agents ignore edits, so editing a message never runs an ability again.

## In the timeline

- **Pills** for apps (the app's icon and title) and abilities (the agent's face and
  "Noa:shortlist"), styled like today's mention pills (`styles/index.css:250-256`).
- **Clicking an app's pill** shows the app where it lives for you: an inline app is scrolled
  to and flashes, a panel app opens its panel tab, a layout app's area is highlighted. A card
  that isn't loaded is paginated to first (as `useFindCard` does for app tabs). Today matrix.to
  links do nothing on click (`components/conversation/links.ts:15`); event permalinks to apps
  get this handler.
- **Clicking an ability's pill** puts `@Noa:shortlist ` in your composer, so you can use it
  again.

## Files

- `core/mentions.ts`: candidates become a union (`member`, `app`, `ability`), plus the filter,
  the colon split and `resolveRefs`.
- `core/at-menu-sources.ts` (new): the room's apps and its agents' abilities, as one pure
  function of the timeline, the layout, your tabs and saved apps, and the listings.
- `useComposerState.ts`: the hint (ghost text) and one ability per message. `ThreadComposer`
  reads the room's timeline from the store for its apps.
- `MentionMenu.tsx`: group headers and the app and ability rows.
- `core/matrix/messages.ts`: `buildTextContent` takes refs, and its markdown and edit fixes.
- `timeline-adapter.ts` and `links.ts`: pills and clicks.
