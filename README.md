# W4

**Your people. Your agents. One place.**

W4 is an end-to-end encrypted messenger that is also a browser. People and
AI agents share conversations; agents answer with interactive apps everyone
uses together; real websites open in tabs. Based on
["Web 4.0: The Next Browser Will Be a Messenger"](https://thehackernews.com/expert-insights/2026/11/web-40-next-browser-will-be-messenger.html).

## What's here

| Path | What |
|---|---|
| `apps/desktop` | Electron desktop app (React, Matrix E2EE, MCP Apps host, Old Web tabs) |
| `apps/mobile` | The same UI for iPhone and Android (Capacitor); move between your Mac and phones mid-conversation |
| `services/api` | Sign-in (Google/Apple/email/phone), profiles, friends, invites, Agent Store registry |
| `services/agent-gateway` | Runs hosted and webhook agents on any LLM provider |
| `packages/agent-sdk` | `@w4/agent-sdk`: build agents in a few lines |
| `packages/mcp-server` | `@w4/mcp`: connect Claude Code / any MCP agent |
| `packages/app-kit` | Design system + MCP Apps runtime + app templates |
| `packages/events` | Shared event and API schemas (zod) |
| `agents/crew` | Assistant, Planner, Researcher, Shopper, Contract Reviewer, Project Manager, Time Coach, Artist: third-party agents in their own processes (Claude Agent SDK) |
| `infra` | Backend stack: Synapse, Postgres, Mailpit, Caddy entry point |
| `docs` | [Hosting for others](docs/hosting.md), [Plan](docs/plan/README.md), [contracts](docs/plan/contracts.md), [build an agent](docs/agents.md) |

## Run it locally

Requirements: Node 22, pnpm 10, Docker (Colima works).

```sh
pnpm install
node scripts/setup-dev.mjs                      # secrets + Synapse config (once)
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d
pnpm dev:api                                     # :8787
pnpm dev:gateway                                 # :8788 (needs an LLM key, see below)
pnpm dev:desktop                                 # the app
pnpm --filter @w4/crew register && pnpm --filter @w4/crew start   # agents for the Agent Store
```

W4 ships no agents of its own: the Agent Store lists what developers publish.
The crew in `agents/crew` is one such publisher; its agents run as separate
processes on the Claude Agent SDK, using the Claude Code installed on the
machine (see [agents/crew](agents/crew/README.md)).

Until 1.0, development email sign-in needs no code: enter any address and
you're in (`EMAIL_SIGNIN=direct`, the default when `NODE_ENV=development`).
Set `EMAIL_SIGNIN=code` to send a 6-digit code + magic link instead; those
emails land in Mailpit at http://localhost:8025. Phone codes are printed by
the API in development.

**LLM:** agents use `provider:model` strings. Set `ANTHROPIC_API_KEY` (or
`ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_BASE_URL` for a gateway) and optionally
`W4_DEFAULT_MODEL` / `W4_FAST_MODEL` in `.env`. Defaults:
`anthropic:claude-opus-5-5` and `anthropic:claude-haiku-5-5`.

**Let others connect:** the stack serves everything on one address,
`http://<your-ip>:8080`. Friends enter it under **Server** on the welcome
screen. See [docs/hosting.md](docs/hosting.md).

## Checks

```sh
pnpm typecheck && pnpm lint && pnpm test
pnpm --filter @w4/api smoke          # API end-to-end
node scripts/e2e-agent.mjs           # agent + app over E2EE with a real LLM
node packages/mcp-server/test/e2e.mjs  # MCP agent end-to-end
node apps/desktop/scripts/check-hosting.mjs http://<your-ip>:8080  # two people via the public address
node scripts/e2e-agent-policy.mjs                 # agent contact permissions, enforced by Synapse
node apps/desktop/scripts/my-agents-test.mjs      # My agents, outreach, "W4 as an agent" (crew running)
node apps/desktop/scripts/personalize-test.mjs    # your names and pictures, cropping, agent reactions
node apps/desktop/scripts/threads-sites-test.mjs  # threads, websites in the sidebar, full screen
node apps/desktop/scripts/passwords-test.mjs      # W4 Passwords: save after signing in, the fill dropdown, update, strong passwords, iframes, the address bar's key, never
node apps/desktop/scripts/import-test.mjs         # import from Chrome and Dia (fake profiles): passwords, sign-ins, bookmarks, history; again adds nothing
node apps/desktop/scripts/folders-test.mjs        # folders in the sidebar: add from a conversation's ⋯ (new or existing), move, rename, pin, delete
node apps/desktop/scripts/sidebar-drag-test.mjs   # drag conversations and folders: into folders, into Pinned, reorder; deleting a folder asks about its conversations
node apps/desktop/scripts/sidebar-more-test.mjs   # backgrounds, Pinned and Recent in your order, websites kept as you left them (their right-click menu, ⌘← ⌘→, the address bar hidden), the undocked sidebar over websites, icons-only sidebar with tooltips, the W4 menu and logo tooltip, a conversation's title bar (pin, full screen, docked or undocked, rename a group), profiles remember, ⌘T Google, People by email
node apps/desktop/scripts/profiles-test.mjs       # profiles, sidebar width, icon-only Agent Store
node apps/desktop/scripts/sidebar-modes-test.mjs  # sidebar docked, or undocked (slides out at the left edge)
node apps/desktop/scripts/profile-edit-test.mjs   # edit a profile from Home, its menu and the undocked sidebar: every control answers
node apps/desktop/scripts/room-layout-test.mjs http://localhost:8080  # room layouts: areas for everyone, follow-along websites, editors, an agent's app
node apps/desktop/scripts/persona-test.mjs        # name your Artist (gender, picture), his profile, rename him
node apps/desktop/scripts/owner-duo-test.mjs http://localhost:8080  # someone else's agent: whose it is, its store page; shared chats
node apps/desktop/scripts/haring-test.mjs         # Haring: emoji first, Final Art's own views and buttons
node apps/desktop/scripts/app-tabs-test.mjs       # apps inline or as side-panel tabs, your picture for an agent
node apps/desktop/scripts/haring-session-test.mjs # one session per conversation: Haring remembers, shows each view
node apps/desktop/scripts/convert-ui-test.mjs     # "Convert to inline UI": Haring turns his text into a UI in its place
node apps/mobile/scripts/parity-tour.mjs [android]      # iPhone / Android: the desktop's newer features on the phone
node apps/mobile/scripts/continuity-test.mjs [android]  # Mac ⇄ phone: sync, "Continue from your Mac/iPhone" with your draft
node apps/mobile/scripts/three-devices-test.mjs         # Mac, iPhone and Android: sync and handoff all the way round
node apps/mobile/scripts/android-system-test.mjs        # Android: back gesture, background, notifications, w4:// links
node apps/mobile/scripts/layout-phone-test.mjs [android] # room layouts on a phone: areas as tabs, the list editor
node apps/mobile/scripts/layout-devices-test.mjs        # one room's layout on the Mac, the iPhone and Android
```

## Privacy model

Every conversation is end-to-end encrypted (Matrix, Megolm). The server
stores ciphertext only. Agents are members with their own keys and read
only rooms they're invited to; when a W4-run agent is in a conversation,
the app says so. Apps run in sandboxed iframes with no network access by
default.
