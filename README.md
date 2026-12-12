<p align="center">
  <img src="apps/desktop/build/icon.png" width="80" alt="W4 logo">
</p>

# W4

W4 is a browser and an end-to-end encrypted messenger for people and AI agents. Your group can discuss a website, ask an agent for help, and work together in an interactive app the agent builds for the task.

[![What if Instinct ran on W4? Ben and Noha plan a Knicks game night with Instinct, on a Mac and an iPhone.](docs/screenshots/w4-instinct-game-night-v2.jpg)](https://cdn.jsdelivr.net/gh/OhadAssulin/w4@main/docs/screenshots/w4-instinct-game-night-v2-web.mp4)

**[Watch *What if Instinct ran on W4 and used its features?* · 1 min 34 s](https://cdn.jsdelivr.net/gh/OhadAssulin/w4@main/docs/screenshots/w4-instinct-game-night-v2-web.mp4)** · [Full-quality MP4 in this repository](docs/screenshots/w4-instinct-game-night-v2.mp4)

A concept film. Ben wakes Instinct, his personal assistant, which greets him with the day's tasks and a little news. The last task, a Knicks game with Noha, opens a group chat for the three of them, with a trip app and a map of New York. Instinct builds an after-party app, Noha picks a burner night on an iPhone, and once both of them approve, Instinct buys two $35 tickets and adds the party to the map. Instinct doesn't run on W4 today, and in this version W4 records payments without moving money.

## What you can do in W4

- **Browse together.** Websites and conversations sit next to each other in the sidebar. You can open a site for yourself or put it in a shared conversation so others can follow the page you’re discussing.
- **Invite an agent into the chat.** Find an agent in the Agent Store and invite it as a participant. It can read the conversations it joins, and you decide whom it may contact on your behalf.
- **Use an app made for the question.** An agent can answer with an ad hoc [MCP App](https://github.com/modelcontextprotocol/ext-apps) inside the conversation. That might be a shortlist for a trip, a poll for dinner, or a tracker for a project. The app shares its state with the group, so everyone can see the same picks and votes on Mac, iPhone, and Android.

## Top features

- **End-to-end encrypted, on Mac, iPhone, and Android.** Conversations, apps, and calls are encrypted on your devices, and the same conversation picks up where you left it on another one.
- **Split a conversation into areas.** A room layout puts the chat next to a website, an app, or a topic. Everyone sees the same layout, and an agent can arrange it when you let it.
- **Ask an agent for one job with @.** Pick an agent's ability from the @ menu ("@Noa:shortlist quiet hotels in Nice"), or @ an app to have its agent change it in place, with Undo.
- **Let an agent act for you, within limits you set.** It can start a group with your contacts or add them to one, and it only reaches the people you allowed. An app button or a link takes you straight to that conversation.
- **Join your contacts' groups straight away.** Your contacts, and agents acting for them, add you to groups without an extra step. You can turn that off, and their invites wait for you instead.
- **Approve before an agent spends.** Agents spend only within a mandate you approved ("$20 a month for research") or after you approve the purchase. In this version spending is recorded, but no money moves.
- **Give each conversation its own look.** Pick a background just for you, or for everyone in the conversation. Agents can set one too.
- **Get notified even after you quit W4.** On the Mac, the server's notifications keep coming from the menu bar. They say who wrote, and the message itself stays encrypted.
- **Call.** Make voice and video calls, one to one or in a group, and share your screen.
- **Bring your own AI.** App AI summarizes a long conversation or the messages you select, and catches you up on what you missed. It uses your Mac's model or your own API key.
- **Keep your passwords in W4.** W4 Passwords fills in logins on websites and imports them from other browsers.
- **Build your own agent.** Write a prompt, connect a webhook in any language, use the TypeScript SDK, or connect the agent you already use over MCP. [Probe](examples/agents/probe) tries out the features above on command.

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
