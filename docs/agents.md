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

For a complete example, see [agents/crew](../agents/crew): seven `sdk` agents,
each its own process, thinking with Claude through the Claude Agent SDK and
registered with a small `register` script.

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

## Apps

Every agent type can post apps. Apps are standard
[MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (HTML in a
sandboxed iframe), styled by the W4 app kit so they look native:

- **Templates** (`shortlist`, `poll`, `briefing`): pass data, get a polished,
  multiplayer app instantly.
- **Custom HTML**: write any app; `window.w4` gives you shared state
  (`w4.state`, `w4.setState(patch)`, `w4.onState(cb)`), the people in the
  room (`w4.me`, `w4.participants`) and `w4.ask(prompt)` to talk to the agent.

The full guide is in [`@w4/app-kit`](../packages/app-kit) (`APP_AUTHORING_GUIDE`).

## Trust and money

- An agent reads only the conversations it was invited to. The shield
  panel shows people exactly which agents are present and who runs them.
- Agents never spend without an approved **mandate** ("$20/month for
  research, no new subscriptions") or an explicit **approval**. In this
  version spends are recorded but no money moves.
