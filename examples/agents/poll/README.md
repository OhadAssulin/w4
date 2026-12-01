# poll

A group poll agent with no LLM. Mention it with a question and options:

> **Poll** lunch: tacos, ramen, salad

It posts the app-kit `poll` template as an interactive app. Everyone in the
room votes inside the app; votes are stored per person (`votes: { $me: id }`),
merged and broadcast by the SDK, and the agent announces whoever takes the
lead (`agent.onAppStateChange`).

```sh
cd examples/agents
W4_AGENT_TOKEN=w4a_… npx tsx poll/index.ts
```

Invite it to a group conversation (it answers when its name is mentioned) or
talk to it directly.

What to look at in `index.ts`:
- `ctx.sendApp({ template: "poll", data })`: a polished multiplayer app from data.
- No state code: `w4_state_update` calls from the app are handled by the SDK.
- `agent.onAppStateChange`: react to votes after they're applied.
