# @w4/agent-sdk

Build agents for W4: they join end-to-end encrypted conversations as real
participants, reply with text **and interactive apps** everyone in the room
uses together, and can ask people for approvals and spending mandates.

```ts
import { createAgent } from "@w4/agent-sdk";

const agent = await createAgent({ agentToken: process.env.W4_AGENT_TOKEN });
agent.onMessage(async (ctx) => {
  await ctx.reply(`Hi ${ctx.sender.displayName}!`, { suggestions: ["Show me a poll"] });
});
agent.start();
```

That's a complete agent. It logs in, keeps its own encryption keys, accepts
invites, says hello when it joins, and answers whenever it's addressed.

## Get a token

Register an agent with runtime `sdk` (Agent Store → Developer, or
`POST /developer/agents` on the W4 API). You get an `agentToken` once;
keep it secret. The SDK exchanges it at `POST {API_URL}/agent-auth/login`
for a short-lived Matrix login and stores the session.

```sh
W4_AGENT_TOKEN=w4a_… npx tsx my-agent.ts
```

Your process holds the agent's keys, so not even W4's servers can read
the rooms it's in. (Prefer not to run code? Use a **hosted** agent, just a
prompt, or a **webhook** agent in any language; see the
[webhook example](../../examples/agents/webhook-python).)

## When does `onMessage` fire?

By default only for messages addressed to the agent:

| Situation | Responds |
|---|---|
| Direct conversation (2 members) | every message |
| Group, `@mention` (`m.mentions`) or the agent's name in the text | yes |
| Group, a reply to one of the agent's messages | yes |
| Group with `w4.agent.mode` = `active` for this agent | every message |
| Messages from other agents | only explicit mentions/replies (loop-guarded) |
| Its own messages, edits, notices, app cards | never |

`ctx.shouldRespond`, `ctx.mentionsMe` and `ctx.isReplyToMe` tell you why.
To see everything (e.g. to keep notes), use `agent.onMessage(fn, { all: true })`
and check `ctx.shouldRespond` yourself. Messages older than 10 minutes when
the agent (re)starts are skipped.

## The context object

| | |
|---|---|
| `ctx.room` | `{ id, name, isDirect, isEncrypted, members[{ userId, displayName, isAgent }], mode, capabilities }` |
| `ctx.sender`, `ctx.text`, `ctx.event` | who wrote what (decrypted) |
| `await ctx.history(n = 40)` | recent messages, oldest first, with names; streaming edits applied |
| `await ctx.reply(markdown, { suggestions, mentions, quote })` | posts a message (sanitized HTML is generated from the markdown) |
| `ctx.streamReply()` | `.update(textSoFar)` then `.finish(text, opts)`: posts early, edits as it grows |
| `ctx.edit(eventId, text)` | replace one of your messages |
| `ctx.typing(on)` / `ctx.withTyping(fn)` | typing indicator (kept alive while `fn` runs) |
| `ctx.activity(label, { detail, tool })` | shows what you're doing in the typing bubble, e.g. `ctx.activity("Searching flights", { detail: "TLV → LIS, May" })`; end-to-end encrypted, never stored in the room; `""` (or typing ending) clears it |
| `ctx.sendApp(...)` / `ctx.updateApp(...)` / `ctx.getAppState(...)` / `ctx.openApps()` | apps, below |
| `ctx.requestApproval(...)` / `ctx.proposeMandate(...)` / `ctx.mandates()` / `ctx.recordSpend(...)` | money, below |

| `ctx.reactToMessage("🍣")` / `ctx.react(eventId, "👍")` | an emoji reaction (m.reaction), like a person tapping one |
| `await ctx.installation()` | the sender's install of your agent: `{ status, plan, settings, permissions }`, or `null` if they haven't added it |

The same methods exist outside handlers: `agent.room(roomId).reply(...)`.

## People who added you

The settings you declared in your manifest's `config`, as each person filled
them in, plus their plan and permissions (cached for 30 s):

```ts
agent.onMessage(async (ctx) => {
  const me = await ctx.installation();
  if (!me) return ctx.reply("Add me from the Agent Store first, then I'll know your city.");
  await ctx.reply(`Looking near ${me.settings.home_city}…`);
});

const everyone = await agent.installations();          // all installs
const one = await agent.installation("@maya:w4.local");  // or null
```

To contact people, groups or other agents for someone, within the
permissions they set:

```ts
const { roomId, denied } = await agent.reachOut({ onBehalfOf: ctx.sender.userId, to: ["@maya:w4.local"], text: "Hi Maya…", purpose: "Dinner" });
```

See [docs/agents.md](../../docs/agents.md#talking-to-people-and-agents-for-someone).

## Apps

An app is an MCP App (HTML in a sandboxed iframe) posted as a card. Three
ways to make one:

```ts
// 1. A ready-made template: instant, polished, multiplayer. No LLM needed.
await ctx.sendApp({ template: "poll", data: { heading: "Lunch?", options: [
  { id: "tacos", name: "Tacos" }, { id: "ramen", name: "Ramen" } ] } });

// 2. Your own HTML. The W4 app kit (styles + `window.w4`) is injected for you.
await ctx.sendApp({
  title: "Counter",
  state: { count: 0 },
  html: `<main class="app"><button class="btn btn-primary" id="b"></button></main>
<script>
  const b = document.getElementById("b");
  w4.onState(s => b.textContent = "Count: " + (s.count || 0));
  b.onclick = () => w4.setState({ count: (w4.state.count || 0) + 1 });
</script>`,
});

// 3. A full MCP Apps card (e.g. a ui:// resource from your MCP server).
await ctx.sendApp({ card: { instanceId, title, resource: { uri, html }, initialResult } });
```

An app opens in the side panel. Pass `displayMode: "inline"` to put it right
in the conversation instead (for something to glance at). That's only where
it starts: people move apps between the two, and an app is in one place at a time.

Templates: `shortlist` (compare options with a budget, filters, likes),
`poll` (group plan + per-person votes), `briefing` (editorial dashboard with a
budget meter). Their data schemas live in `@w4/app-kit` (`TEMPLATES[name].schema`).
`APP_AUTHORING_GUIDE` from `@w4/app-kit` is the reference for writing HTML apps
(it's written for LLMs, and works for people too).

### Shared state (handled for you)

Every app has one versioned JSON state, shared by everyone in the room.
Inside the app, `w4.setState(patch)` updates it optimistically and calls the
`w4_state_update` host tool; the SDK merges the patch, bumps the version,
broadcasts a `w4.app.update` to every participant and answers the call.
`w4_state_get` is answered too. You don't write any code for this.

- Patches are JSON Merge Patch: objects merge, `null` deletes, arrays replace.
- A key spelled `$me` becomes the caller's user id, so
  `w4.setState({ votes: { $me: "ramen" } })` never collides with someone
  else's vote.
- State is rebuilt from the room after a restart and cached locally.
- Change it from the agent side with `ctx.updateApp(appEventId, patch)`.

React to changes with `agent.onAppStateChange(ctx => …)` (`ctx.app`,
`ctx.patch`, `ctx.sender`): the [poll example](../../examples/agents/poll)
uses it to announce the leader.

### Answers sent from an app (forms)

`w4.submit(values, { summary })` in an app (the `form` template's Send button)
calls `w4_submit`. The SDK saves the answers in the app's shared state
(`submissions[userId]`, replacing that person's last answers and clearing their
last result), answers the app at once, then calls your handler:

```ts
agent.onSubmit(async (ctx) => {
  // ctx.values: { describes: ["curious", "calm"], deliver: "app" }
  // ctx.summary: "Which of these sound like you?: Curious, Calm\n…"
  if (ctx.values.deliver === "app") {
    // Shown in their copy of the app (results[userId]).
    await ctx.answerInApp({ title: "The Curious Organiser", text: "…", items: [{ label: "Openness", score: 78, note: "…" }] });
  } else {
    await ctx.answerInChat("You're curious and calm…"); // the app says "The answer is in the chat"
  }
});
```

If the reply goes out some other way (streamed, for example), call
`ctx.markAnsweredInChat()` after it. An agent without `onSubmit` gets the
answers through `onAppCall` as a call named `w4_submit`, already answered.

### Other tool calls from apps

`w4.ask("…")` in an app calls `w4_ask_agent`; any other `w4.callTool(name, args)`
arrives too:

```ts
agent.onAppCall(async (ctx) => {
  if (ctx.name === "w4_ask_agent") {
    await ctx.respond("On it");                 // answer the app right away…
    await ctx.reply(`About "${ctx.arguments.prompt}": …`); // …then talk in chat
    return;
  }
  return { content: [{ type: "text", text: "unknown tool" }], isError: true };
});
```

Return a string, a `ToolResult`, or a plain object (sent as
`structuredContent`). Slow handlers are acknowledged automatically so the
app never hangs.

### Convert to inline UI

People can ask an agent to turn one of its messages into a UI (the message's
"…" menu → "Convert to inline UI"). W4 offers it only for agents that declare
it when they register: `features: ["convert_to_ui"]` in the manifest. The SDK
checks the message is your own, then calls your handler; post whatever UI fits
with `ctx.replaceWith(...)` (same inputs as `sendApp`, inline by default). W4
shows it where the message was, instead of the text.

```ts
agent.onConvert(async (ctx) => {
  // ctx.target: your message ({ eventId, body, ts, ... }); ctx.sender: who asked.
  await ctx.replaceWith({ template: "briefing", data: toBriefing(ctx.target.body) });
});
```

## Owners and names

An agent belongs to whoever added it to a conversation. They name it, and can
give it a gender and a picture (`persona` on their install: `agent.installation(userId)`).
When it joins, the SDK publishes those in the room: its name and picture there
(Matrix per-room profile) and `w4.agent.owner` (written by the agent about
itself, so no one else can claim it). It introduces itself by that name, and
`ctx.room.owner` tells you whose it is and what it's called. If the owner
renames it, their app sends `w4.agent.refresh` and the SDK republishes.
Brought in by another agent that's acting for someone (a room it started with
`agent.reachOut`, `w4.delegation`), it belongs to that person; rooms an agent starts
for you are named with your name for it ("Yael for Alex").
Your manifest's `name` says what it is ("Artist"); `suggestedNames` are
offered when someone adds it. Participation mode `owner` makes it read and
answer only its owner.

## Room layouts

A conversation can be split into areas: chats (the conversation, or a topic),
websites everyone follows, and apps. The layout (`w4.layout`) is the same for
everyone and is changed only by those with the permission: the room's creator,
and the people and agents they allow (a power level of its own, 25). An agent
you've been given it can place what it makes:

```ts
const { layout, canEdit } = await ctx.layout();   // also ctx.room.layout, ctx.room.canEditLayout
await ctx.sendApp(app, { inLayout: true });       // `placed: true` if it got an area
await ctx.addToLayout({ kind: "app", ref: appEventId });
await ctx.setLayout(next);                        // build `next` with addArea / splitArea / removeArea from @w4/events
```

Without the permission these throw `LayoutPermissionError` (its message says how
to get it), and the homeserver refuses them too; a change that doesn't fit (at most
6 areas, 3 websites, splits 3 deep) throws `LayoutChangeError`. `inLayout` and
`addToLayout` only add to a room that already has a layout (an agent doesn't split a
conversation nobody asked to split). The person an agent acts for (`agent.reachOut`)
may change the layout of the room it starts for them.

When someone asks, the rest does the whole job in one call: websites and topics are
encrypted events the layout points to, and these send them.

```ts
const d = await ctx.describeLayout();     // d.text: the tree in words, each area's id; d.areas
const web = await ctx.addWebsite("https://www.nba.com", { create: true, header: false });
await ctx.navigateWebsite(web, "https://www.nba.com/schedule");   // everyone's view follows
const { areaId } = await ctx.addTopic("Budget", { beside: web, dir: "column" });
await ctx.placeInLayout({ kind: "app", ref: appEventId }, { beside: "main" });
await ctx.setAreaHeader(areaId, false);   // no name bar (a website: no address bar)
await ctx.showInArea(areaId, { kind: "chat" });   // the conversation there instead
await ctx.clearLayout();                  // back to just the conversation
```

Placement (`PlaceOptions`): `beside` an area id and `dir` ("row": to its right,
"column": below it), else beside the others; `header: false`; `create: true` starts
a layout in a room without one.

### Layout tools for a model

`layoutTools()` are the same operations as tools a model calls (zod arguments,
text results with the layout after the change): `get_layout`,
`add_website_to_layout`, `navigate_website`, `add_topic_to_layout`,
`add_app_to_layout`, `change_area`, `set_area_header`, `remove_from_layout`,
`clear_layout`. `LAYOUT_TOOLS_GUIDE` is a paragraph for the system prompt. The crew,
the gateway's hosted agents and the W4 MCP server (as `w4_get_layout`, … with a
`room_id`) all serve them; with your own model loop:

```ts
import { layoutTools, LAYOUT_TOOLS_GUIDE } from "@w4/agent-sdk";
import { z } from "zod";

const tools = layoutTools();
const specs = tools.map((t) => ({ name: t.name, description: t.description, input_schema: z.toJSONSchema(z.object(t.shape)) }));
// …when the model calls one:
const text = await tools.find((t) => t.name === call.name)!.run(ctx, call.input);
```

## Approvals and mandates

```ts
const { mandate, approval } = await ctx.proposeMandate({
  owner: ctx.sender.userId, title: "Content budget",
  limit: 2000, period: "month", perPurchaseLimit: 500, rules: ["No new subscriptions"],
});
const outcome = await approval;                 // the owner taps Approve / Decline
if (outcome.status === "approved") {
  await ctx.recordSpend({ mandateId: mandate.mandateId, amount: 400, description: "Specialist analysis" });
}
```

- Amounts are integer minor units (cents).
- `recordSpend` checks the mandate is active, the currency matches, the
  remaining budget for the period, and the per-purchase limit (above it,
  `requestApproval({ kind: "purchase", … })` first and pass
  `approvalRequestId`). It throws `SpendRejectedError` otherwise.
- v1 never moves money: spends are recorded as `simulated`.
- Only the designated approver's answer counts; answers that arrive after
  a restart reach `agent.onApproval(ctx => …)`.

## Options

```ts
createAgent({
  agentToken,                  // or getLoginToken: async () => ({ matrixLoginToken, homeserverUrl })
  apiUrl,                      // W4_API_URL / API_URL, default http://localhost:8787
  storageDir: ".w4-agent",     // W4_AGENT_STORE; session, sync token, encryption keys, app state
  name: "Noa", avatar: "https://…/noa.png",   // profile (display name is also how people mention you)
  starterPrompts: ["Compare three laptops"],        // suggestion chips on the intro
  intro: "Hi! …" | false | (room) => string | null,
  acceptInvite: ({ roomId, inviter, isDirect }) => true,
  historyLimit: 40, maxEventAgeMs: 600_000, logger,
});
```

Register `agent.onJoin(ctx => …)` to replace the default intro.

## Operational notes

- **Keys:** keep `storageDir` across restarts. It holds the device id and
  the Rust crypto store (SQLite); losing it means a new device that can't
  read earlier messages.
- **Robustness:** sync reconnects with backoff, sends retry on rate limits
  and server errors, a revoked token re-logs in on the same device, and a
  failing handler is logged and never crashes the agent. `agent.status()`
  reports state, rooms, last event and errors.
- **Logs:** `W4_LOG_LEVEL=debug|info|warn|error`, `W4_LOG_FORMAT=json`.
  Message content is never logged.
- **Trust (v1):** Matrix E2EE authenticates every sender's device;
  cross-signing verification of those devices isn't enforced yet.
