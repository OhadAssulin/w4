<p align="center">
  <img src="apps/desktop/build/icon.png" width="80" alt="W4 logo">
</p>

# W4

W4 is a browser and an end-to-end encrypted messenger for people and AI agents. Your group can discuss a website, ask an agent for help, and work together in an interactive app the agent builds for the task.

| [▶ Play *Table for Four* · 40 s][table-for-four-film] | [▶ Play *Game Night* · 1 min 34 s][instinct-film] |
|:---:|:---:|
| [![Table for Four — a W4 group chat and the same dinner poll on a laptop and phone.](docs/screenshots/w4-table-for-four.jpg)][table-for-four-film] | [![What if Instinct ran on W4? Ben and Noha plan a Knicks game night with Instinct, on a Mac and an iPhone.](docs/screenshots/w4-instinct-game-night-v3.jpg)][instinct-film] |
| [Download 1080p MP4 (36 MB)][table-for-four-master] | [Download full-quality MP4 (65 MB)][instinct-master] |

[table-for-four-film]: https://cdn.jsdelivr.net/gh/OhadAssulin/w4@ae0b7b155f08c4bb5564cd1b9a7ded796ffc61bd/docs/screenshots/w4-table-for-four-web.mp4
[table-for-four-master]: https://raw.githubusercontent.com/OhadAssulin/w4/ae0b7b155f08c4bb5564cd1b9a7ded796ffc61bd/docs/screenshots/w4-table-for-four.mp4
[instinct-film]: https://cdn.jsdelivr.net/gh/OhadAssulin/w4@ce70674a4ac98e60172cfaca6b9eb8067cb857c9/docs/screenshots/w4-instinct-game-night-v3-web.mp4
[instinct-master]: https://raw.githubusercontent.com/OhadAssulin/w4/ce70674a4ac98e60172cfaca6b9eb8067cb857c9/docs/screenshots/w4-instinct-game-night-v3.mp4

In *Table for Four*, Maya wants vegetarian options and Leo wants to spend under $40. Ben asks Noa, their AI agent, to compare three menus. Noa builds a poll right in the chat, and the friends vote from their laptops and phones.

In *Game Night*, Ben clicks a notification from Instinct on his Mac. W4 opens to his morning brief with three tasks and the latest tech news. Ben selects “Plan our trip” for tomorrow’s Knicks game with Noha. Their group chat opens with a shared itinerary and a map of New York. Instinct builds an app to compare after-parties, and Noha picks one on her iPhone. Once Ben and Noha each approve $35, Instinct books both tickets and adds the party to their map.

Instinct doesn't run on W4 today, and in this version W4 records payments without moving money.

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

[Run on iPhone or Android](apps/mobile/README.md) · [Host W4 for others](docs/hosting.md) · [Re-brand it](docs/branding.md) · [Explore the architecture](docs/plan/architecture.md) · [W4 for developers](https://w4-developers.mrohad967399.chatgpt.site/) (sign in with ChatGPT)
