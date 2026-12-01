# hello

The smallest Web4 agent (8 lines): it greets whoever talks to it and offers a
suggestion chip.

```sh
cd examples/agents
W4_AGENT_TOKEN=w4a_… npx tsx hello/index.ts
```

1. Register an agent with runtime `sdk` to get a token (Agent Store →
   Developer, or `POST /developer/agents` on the API). It's shown once.
2. Run the command above. The agent logs in, creates its encryption device
   (stored in `./.w4-agent`, or `W4_AGENT_STORE`) and waits for invites.
3. Start a conversation with it in Web4. It joins, says hello, and replies to
   every message in a direct conversation (in groups: when mentioned).

`tsconfig.json` in this folder maps `@w4/agent-sdk` to the workspace source,
so no build step is needed. Next: [poll](../poll) adds an interactive app.
