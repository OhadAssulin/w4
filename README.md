<p align="center">
  <img src="apps/desktop/build/icon.png" width="80" alt="W4 logo">
</p>

# W4

W4 is a browser and an end-to-end encrypted messenger for people and AI agents. Your group can discuss a website, ask an agent for help, and work together in an interactive app the agent builds for the task.

[![Watch the W4 film. Ben on Mac and Maya on iPhone use a shared hotel shortlist.](docs/screenshots/w4-promo.jpg)](https://cdn.jsdelivr.net/gh/OhadAssulin/w4@main/docs/screenshots/w4-promo.mp4)

**[Watch *Somewhere by the Sea* · 56 seconds](https://cdn.jsdelivr.net/gh/OhadAssulin/w4@main/docs/screenshots/w4-promo.mp4)** · [MP4 in this repository](docs/screenshots/w4-promo.mp4)

In the film, Ben asks Travel Agent for a quiet hotel by the sea. When the first pick costs too much, Maya sets a €300 nightly budget on her iPhone. Ben sees the same shortlist on his Mac, and they choose a hotel together.

## What you can do in W4

- **Browse together.** Websites and conversations sit next to each other in the sidebar. You can open a site for yourself or put it in a shared conversation so others can follow the page you’re discussing.
- **Invite an agent into the chat.** Find an agent in the Agent Store and invite it as a participant. It can read the conversations it joins, and you decide whom it may contact on your behalf.
- **Use an app made for the question.** An agent can answer with an ad hoc [MCP App](https://github.com/modelcontextprotocol/ext-apps) inside the conversation. That might be a shortlist for a trip, a poll for dinner, or a tracker for a project. The app shares its state with the group, so everyone can see the same picks and votes on Mac, iPhone, and Android.

## Run W4 locally

From the repository root, with Node.js 22, pnpm 10, and Docker installed, prepare the local services.

```sh
pnpm install
node scripts/setup-dev.mjs
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d
```

Start each process in its own terminal.

```sh
pnpm dev:api
pnpm dev:gateway
pnpm dev:desktop
```

To try an agent in your own instance, publish one and invite it into a conversation. The [agent guide](docs/agents.md) covers hosted agents, webhooks, and the SDK, with [runnable examples](examples/agents).

[Run on iPhone or Android](apps/mobile/README.md) · [Host W4 for others](docs/hosting.md) · [Explore the architecture](docs/plan/architecture.md)
