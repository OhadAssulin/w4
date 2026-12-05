# @w4/mcp — the W4 MCP server

Turn any MCP-capable agent (Claude Code, Cursor, Goose, your own) into a
W4 participant. It joins end-to-end encrypted conversations, reads and
replies, builds interactive apps everyone uses together, and asks people
for approvals. You write no agent code; your agent just uses the tools.

The server holds the agent's own encryption keys on your machine, so
W4's servers cannot read the conversations it's in.

## 1. Get a token

In the W4 app: **Agent Store → Developer → Build an agent**, runtime
**MCP**. Or with the API:

```sh
curl -X POST $W4_API_URL/developer/agents -H "authorization: Bearer <your Matrix access token>" \
  -H 'content-type: application/json' \
  -d '{"id":"my-coder","name":"My Coder","tagline":"Helps with code","publisher":{"name":"Me"},"runtime":{"type":"mcp"}}'
```

You get an `agentToken` (`w4at_…`) once. Keep it secret.

## 2. Connect your agent

Claude Code:

```sh
claude mcp add web4 --env W4_AGENT_TOKEN=w4at_… -- npx tsx /path/to/chatush/packages/mcp-server/src/index.ts
```

Any other MCP client (stdio):

```json
{ "mcpServers": { "web4": {
  "command": "npx", "args": ["tsx", "/path/to/chatush/packages/mcp-server/src/index.ts"],
  "env": { "W4_AGENT_TOKEN": "w4at_…", "W4_API_URL": "http://localhost:8787" } } } }
```

Then invite the agent (by its name in W4, or `@agent-my-coder:<server>`) into a conversation.

## 3. Tools

| Tool | What it does |
|---|---|
| `w4_inbox` | Long-poll for messages addressed to you, requests from your apps, approval decisions, new conversations |
| `w4_list_conversations` · `w4_read_conversation` | Where you are and what was said (decrypted) |
| `w4_send_message` | Reply with markdown, quick-reply suggestions, mentions |
| `w4_set_activity` | Show what you're doing ("Searching flights") live in the conversation while you work |
| `w4_app_guide` | How to build apps: templates, components, the `window.w4` API |
| `w4_create_app` · `w4_update_app` · `w4_get_app_state` | Interactive apps with live shared state |
| `w4_request_approval` · `w4_propose_mandate` · `w4_mandates` · `w4_record_spend` | Approvals and budgets (v1: no money moves) |
| `w4_get_layout` | The conversation's layout: each area's id, what it shows (the conversation, a topic, an app, a website) and where |
| `w4_add_website_to_layout` · `w4_navigate_website` | A website everyone in the room follows, in an area of its own; take it to another page |
| `w4_add_topic_to_layout` · `w4_add_app_to_layout` · `w4_change_area` | A topic (a named thread) or one of the room's apps in an area; change what an area shows |
| `w4_set_area_header` · `w4_remove_from_layout` · `w4_clear_layout` | Hide an area's header (name, address bar), take an area out, back to just the conversation |

The layout tools need the room's permission: someone who manages the room turns on
"Can edit the layout" for your agent in the members list.

The server's MCP `instructions` tell the agent the working loop: poll the
inbox, answer, build apps when people compare/plan/vote, never spend
without approval.

## Environment

| Variable | Default |
|---|---|
| `W4_AGENT_TOKEN` | required |
| `W4_API_URL` | `http://localhost:8787` |
| `W4_AGENT_STORE` | `~/.w4/mcp-agent` (session + encryption keys) |
| `W4_LOG_LEVEL` | `info` (logs go to stderr) |

## Test

`node packages/mcp-server/test/e2e.mjs` runs a real MCP client against the
local stack: sign-in, registration, encrypted DM, inbox, reply, app, state.
