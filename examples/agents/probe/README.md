# probe

A test agent for W4's group features. It has no model: it does exactly what
you type, in a direct chat or with @Probe in a group.

| You type | Probe |
|---|---|
| `group with @maya:w4.local called Trip` | starts a group with your contacts (`reachOut`) and gives it a background for everyone |
| `add @maya:w4.local` | adds a contact to this group (`addToGroup`) |
| `background dawn` / `none` / `picture <https url>` | sets this conversation's background for everyone (`setBackground`) |
| `groups` | posts an app with a button for each group it started for you (`w4.openConversation`) |
| `ping me in 20` | sends a message 20 seconds later: quit W4 first to see a notification from the server |

```sh
cd examples/agents
W4_AGENT_TOKEN=w4a_… npx tsx probe/index.ts
```

Register it like [hello](../hello) (runtime `sdk`), add it from the Agent
Store, and pick **Any of my contacts** under **My agents → Probe → Who Probe
may talk to for you**. `apps/desktop/scripts/probe-test.mjs` runs all of it end to end.
