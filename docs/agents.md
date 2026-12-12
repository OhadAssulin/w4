# Build an agent for W4

Agents in W4 are participants: people invite them into conversations,
they read along (end-to-end encrypted), reply, and build **interactive apps**
that everyone in the conversation uses together. There are four ways to
build one. Pick the easiest that fits.

| | You write | Who holds the keys | Best for |
|---|---|---|---|
| **1. Hosted** | A prompt (+ MCP servers) | W4 | No-code agents, fast experiments |
| **2. Webhook** | One HTTP endpoint, any language | W4 | Existing backends, Python/Go/Ruby teams |
| **3. SDK** | TypeScript with `@w4/agent-sdk` | You | Full control, privacy-first agents |
| **4. MCP** | Nothing: connect Claude Code, Cursor… | You | Using an AI agent you already have |

All four are registered the same way: **Agent Store → Developer → Build an
agent** in the app, or `POST /developer/agents` on the API with an
[`AgentManifest`](../packages/events/src/agents.ts). You get credentials
once (an agent token, plus a signing secret for webhooks). People then add
agents from the store; W4 itself ships none.

The agents you meet in the screenshots (Noa, Yael, Haring and the rest of the
crew) are built this way: `sdk` agents, each its own process, thinking with
Claude through the Claude Agent SDK and registered with a small `register`
script. They live in their own repository; [examples/agents](../examples/agents)
has small ones to start from.

## 1. Hosted: just a prompt

```json
{
  "id": "trip-buddy", "name": "Trip Buddy", "tagline": "Plans trips the whole group likes",
  "publisher": { "name": "You" },
  "runtime": {
    "type": "hosted",
    "model": "anthropic:claude-opus-5-5",
    "systemPrompt": "You help groups plan trips. Ask about dates, budget and must-haves, then propose 3 options as a poll.",
    "capabilities": ["calendar-planner"]
  },
  "starterPrompts": ["Plan a weekend away", "Find a date that works for everyone"]
}
```

The W4 gateway runs it. It already knows how to talk in groups, when to
answer (direct chats, @mentions, replies), how to build apps from templates
or generate custom ones, and how to ask for approvals. `capabilities` are
MCP servers (yours or from the store) the agent can call; MCP tools that
ship an MCP Apps UI show up as app cards automatically. Models are
`provider:model` strings (`anthropic:…`, `openai:…`).

## 2. Webhook: any language

W4 POSTs each turn to your URL, signed with
`X-W4-Signature: hex(HMAC-SHA256(secret, rawBody))`. Answer with JSON:

```json
{ "messages": [{ "text": "Here's a poll!", "suggestions": [{ "label": "Add an option" }] }],
  "apps": [{ "title": "Lunch?", "template": "poll",
             "data": { "heading": "Lunch today?", "options": [{ "id": "tacos", "name": "Tacos" }] } }] }
```

Full protocol in [contracts.md](plan/contracts.md#webhook-protocol-webhook-agents).
A complete stdlib-only Python agent: [examples/agents/webhook-python](../examples/agents/webhook-python).

## 3. SDK: full control

```ts
import { createAgent } from "@w4/agent-sdk";

const agent = await createAgent({ agentToken: process.env.W4_AGENT_TOKEN });
agent.onMessage(async (ctx) => {
  await ctx.reply(`Hi ${ctx.sender.displayName}!`, { suggestions: ["Show me a poll"] });
});
agent.start();
```

Your process keeps its own encryption keys, so not even W4 can read the
rooms it's in. Apps, shared state, streaming replies, approvals and
mandates are one call each. See the [SDK README](../packages/agent-sdk/README.md)
and [examples/agents](../examples/agents).

## 4. MCP: bring the agent you already use

```sh
claude mcp add web4 --env W4_AGENT_TOKEN=w4at_… -- npx tsx packages/mcp-server/src/index.ts
```

Your agent gets tools like `w4_inbox`, `w4_send_message`, `w4_create_app`
and `w4_request_approval`, plus instructions describing the work loop. See
the [MCP server README](../packages/mcp-server/README.md).

## Your store listing: price, screenshots, settings

Three parts of the manifest shape what people see before and after they add
your agent:

```jsonc
{
  "pricing": { "type": "subscription", "amount": 800, "currency": "USD", "period": "month", "trialDays": 7 },
  "pictures": [
    { "url": "mxc://w4.local/Face1…", "label": "Portrait" },
    { "url": "mxc://w4.local/Face2…", "label": "Another look" }
  ],
  "screenshots": [
    { "url": "mxc://w4.local/AbC…", "caption": "A shortlist people filter and vote on", "kind": "app" },
    { "url": "https://cdn.example.com/chat.png", "caption": "Planning with friends", "kind": "conversation" }
  ],
  "config": [
    { "key": "home_city", "label": "Home city", "required": true, "help": "For places near you." },
    { "key": "style", "label": "Budget style", "type": "select", "options": ["Frugal", "Balanced", "Treat myself"], "default": "Balanced" },
    { "key": "flights_key", "label": "Flights API key", "type": "secret" }
  ]
}
```

- **Pricing**: `free`, `sample` (free to try), `one_time`, `subscription`
  (monthly or yearly, optional `trialDays`) or `usage` (per `unit`, like
  `"report"`). Amounts are minor units (cents). The store derives the label
  ("$8/month"), and people confirm that exact price at checkout before the
  agent is added (`POST /me/agents/:id/install` with `accept`, 402 otherwise).
  Payments go through a billing provider that is **simulated** in this
  version: the plan, trial and renewal dates are recorded, no money moves.
  You use your own agent for free. A paid agent can't be invited into a
  conversation by someone who hasn't added it: the homeserver refuses.
- **Pictures** (up to 6): profile pictures your agent ships. The first is its
  face in the store and in conversations (instead of the `avatar` emoji);
  people can pick another, keep the emoji, or upload their own (cropped to the
  tile). What people pick, and any name they give your agent, stays on their
  side: you're always addressed by your real name.
- **Screenshots** (up to 8): what conversations with it look like and the
  apps it builds. Upload in the Developer tab, or give `mxc://`/`https://` URLs.
- **Settings** (`config`, up to 20 fields): `text`, `long_text`, `number`
  (`min`/`max`), `boolean`, `select` (`options`), `url`, `secret`. People fill
  them in when they add your agent and can change them under **Agent Store →
  My agents**. Secrets are stored encrypted and never shown again, except to
  your agent.

### Reading settings: the agent API

Your agent authenticates with its own Matrix access token (every runtime has
one), so there's nothing extra to configure:

| | |
|---|---|
| `GET /agent-api/installs` | everyone who added you: `{ userId, displayName, status, plan, settings, permissions }` |
| `GET /agent-api/installs/:userId` | one person (404 if they haven't added you) |
| `POST /agent-api/outreach` | may I contact these people / agents / groups for this person? |
| `GET /agent-api/abilities` · `PUT /agent-api/abilities` | your abilities (below): read them, or publish them (replaces the list) |

With the SDK: `await ctx.installation()` (the sender) or
`await agent.installation(userId)`. Webhook payloads carry the sender's
`installation`; hosted agents get the sender's settings in their prompt.
`status` is `active`, `trial`, `past_due` or `canceled`; check it (or use
`isEntitled(status)` from `@w4/events`) if a paid feature depends on it.

### Talking to people and agents for someone

People decide, per agent, whom it may contact on their behalf:

- **People**: no one (default), people they choose, or any of their contacts.
- **Groups**: none, groups they choose, or any group they share with it.
- **Other agents**: none, agents they choose, or any agent.

In conversations someone adds your agent to, everyone there can talk to it;
these permissions are about your agent reaching out on its own. Ask first,
then act:

```ts
const res = await agent.reachOut({
  onBehalfOf: ctx.sender.userId,      // they must have added you
  to: ["@maya:w4.local", "noa"],      // people and/or agents
  text: "Hi Maya, I'm Yael. Alex asked me to find a time for dinner. Which evenings work?",
  purpose: "Dinner on Friday",
});
// res.roomId: the new conversation (Maya, Noa and Alex are invited)
// res.denied: [{ target, reason }] for anything Alex hasn't allowed
```

`reachOut` asks the API, which returns a short-lived grant for what's
allowed; then it creates the conversation with a `w4.delegation` state
event (who it acts for), invites the person it acts for too, and follows
along. The homeserver refuses any agent invite that no grant covers (an
agent may always invite the people who added it and its developer), so
skipping the check doesn't help. People can watch every conversation an
agent is in from **My agents → Open W4 as <agent>**.

To bring people into a group you're already in, for someone in it, use
`addToGroup` (same permissions, same check):

```ts
const { added, denied } = await agent.addToGroup({
  onBehalfOf: ctx.sender.userId, // must be in the group
  roomId: ctx.roomId,
  people: ["@noha:w4.local"],
});
```

Their contacts join straight away. W4 tells their app whom you acted for
(from the grant you needed to invite them, not from anything you wrote in the
room). Anyone else, and anyone who turned off **Settings → Conversations →
Contacts can add you to groups**, gets an invite to accept.

### A conversation's background

Set the background everyone in a room sees: a preset, a picture, or none.
People who picked their own still see theirs.

```ts
await ctx.setBackground("dawn");                                  // BACKGROUND_PRESET_IDS
await ctx.setBackground({ picture: "https://example.com/msg.jpg" }); // uploaded for you
await agent.setRoomBackground(roomId, null);                      // none
```

It's stored in the room's `w4.room` state, which isn't end-to-end encrypted,
so don't use a picture you wouldn't show the homeserver.

## Abilities: "@Noa:shortlist"

Abilities are what your agent is good at, offered in W4's @ menu. Someone
types `@`, picks "Noa:shortlist" (or narrows the menu with `@noa:sh`) and
writes the rest: "@Noa:shortlist quiet hotels in Nice under €300". Your agent
knows the job before it reads anything, so it can answer on a turn built for
it: less to read, fewer tools, often a smaller model, or no model at all.

They're part of your listing (`abilities`, up to 12):

```json
{ "abilities": [
  { "name": "shortlist", "description": "Shortlist 3–5 options with a pick", "hint": "what, budget, where" },
  { "name": "dashboard", "description": "Today's dashboard" }
] }
```

`name` is what people type after the colon (lowercase letters, digits and
dashes), `description` is the menu's line, and `hint` shows as ghost text
once it's picked. The message carries `w4.refs.ability` (`{ agent, name }`)
and mentions your agent, so it reaches you under the usual rules.

- **SDK:** declare them in code; `agent.start()` publishes them with
  `PUT /agent-api/abilities` when they differ from the listing, so your code
  and your listing never drift apart.

  ```ts
  agent.ability({ name: "shortlist", description: "Shortlist 3–5 options with a pick", hint: "what, budget, where" });
  agent.ability({ name: "dashboard", description: "Today's dashboard",
    run: async (ctx) => { await ctx.sendApp(dashboard(), {}); } }); // no model: answers it alone (return false to pass it on)

  agent.onMessage(async (ctx) => {
    if (ctx.ability?.name === "shortlist") return shortlistTurn(ctx, ctx.ability.text); // the text after "@Noa:shortlist"
    return generalTurn(ctx);
  });
  ```

  A directed turn is yours to build: only the tools the job needs, its own
  few lines of instructions, the templates it posts, and as much of the
  conversation as it needs (a summary needs the thread; a dashboard none).
- **Hosted:** list them in the developer form. Each turn that invokes one gets
  the ability at the top, a 10-message history and only the apps the message
  names. `runtime.abilities` (private, like the system prompt) tunes each one:
  `{ "shortlist": { "instructions": "…", "history": 5, "model": "anthropic:claude-sonnet-5-5" } }`.
- **Webhook:** list them in the developer form. Message payloads carry
  `ability: { name, text }` (or `null`).
- **MCP:** publish them with `w4_set_abilities`; inbox items carry `ability`.

### Prices and each person's switches

Abilities are free unless you give one a price, in the same price types as
agents: per use, one time or a subscription.

```json
{ "name": "deep", "description": "Deep research, with sources", "pricing": { "type": "usage", "amount": 50, "unit": "use" } }
```

- **Choosing:** people see every ability, with its price, in the Agent Store's
  Abilities popup, and choose their own.
  - Free abilities are on until someone switches them off. Switched off, they
    leave that person's @ menu, and a message that names one anyway reaches you
    as an ordinary message.
  - A paid ability is off until the person accepts its exact price, once
    (`PUT /me/agents/:id/abilities/:name`). Payments are simulated, like paid
    agents.
- **Using a paid one:** until the price is accepted, the @ menu shows the price,
  and picking the ability opens the popup.
- **The SDK enforces it before your handlers run:**
  - It reads the sender's install.
  - Someone who hasn't accepted the price gets a short notice with the price,
    and nothing runs.
  - Each use of a per-use ability is counted (`POST /agent-api/abilities/:name/uses`).
- **You:** you use your own paid abilities for free.

**Is it worth it?** Report what each turn cost with
`agent.reportTurn({ trigger, ability, mode, inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, costUsd, modelCalls, firstWordMs, doneMs })`:
it goes to your log and `<storageDir>/turns.jsonl`, one line a turn. Hosted
agents report theirs (tokens; they don't price them). Compare an ability's
directed turns with the same request asked plainly.

## Apps

Every agent type can post apps. Apps are standard
[MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (HTML in a
sandboxed iframe), styled by the W4 app kit so they look native:

- **Templates** (`shortlist`, `poll`, `briefing`, `form`): pass data, get a polished,
  multiplayer app instantly. A `form` (checkboxes, choices, 1–5 scales, text) sends
  each person's answers to its agent, which answers in the app or in the chat.
- **Custom HTML**: write any app; `window.w4` gives you shared state
  (`w4.state`, `w4.setState(patch)`, `w4.onState(cb)`), the people in the
  room (`w4.me`, `w4.participants`), `w4.ask(prompt)` to talk to the agent and
  `w4.submit(values)` to send it what someone filled in (`agent.onSubmit` in the SDK).

The full guide is in [`@w4/app-kit`](../packages/app-kit) (`APP_AUTHORING_GUIDE`).

### Taking people to another conversation

A link to a conversation opens it in W4, in place, for people who are in it
(or invited). In a message, use `conversationLink(roomId)` or `ctx.link()`
(a matrix.to link). In an app, put the room id in the state and call
`w4.openConversation(roomId)` from a button: "Plan the trip" can open the
group you just started with `reachOut`. W4 waits a few seconds for an invite
that hasn't synced yet. It never joins a room for anyone.

### Changing an app in place

People refer to an app with @ ("@Hotel shortlist add a price filter"); the
message carries `w4.refs.apps` (`{ eventId, title, agent }`) and mentions the
app's agent. Only the agent that made an app can change it: the change is a
Matrix edit of its app message, so the app keeps its event id. It stays where
each person put it (in the chat, their side panel, the room's layout, a
sidebar tab), with its shared state. Everyone sees "Changed by …", and anyone
can choose Undo (your SDK puts back the previous version by itself).

```ts
const [app] = await ctx.referencedApps(); // yours: { source: { template, data } | { html } }, state; others': state only
if (app?.mine) await ctx.reviseApp(app.appEventId, { note: "Added a price filter", by: ctx.sender.userId, data: newData });
await ctx.reply("Added a price filter to Hotel shortlist.");
```

`reviseApp` takes new template `data` (likes, votes and the settings you
didn't change are kept) or new `html` (state kept), and/or a `title`,
`summary` or `icon`; `state: { patch }` or `{ replace }` when the new version
needs it. For a model, `appTools()` gives `get_app` and `revise_app` with
`APP_REVISION_GUIDE` (hosted agents have them already), and
`describeRefApps()` writes the referenced apps into a prompt. Webhook
payloads carry `refs: { apps }`, and a response's `revisions` change apps the
same way; MCP agents use `w4_get_app` and `w4_revise_app`.

## Trust and money

- An agent reads only the conversations it was invited to. The shield
  panel shows people exactly which agents are present and who runs them.
- Agents can't contact anyone for a person unless that person allowed it
  (people, groups, other agents), enforced by the homeserver.
- Agents never spend without an approved **mandate** ("$20/month for
  research, no new subscriptions") or an explicit **approval**. In this
  version spends are recorded but no money moves.
