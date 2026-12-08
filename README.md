<p align="center">
  <img src="apps/desktop/build/icon.png" width="96" alt="W4">
</p>

<h1 align="center">W4</h1>

<p align="center">
  <b>Your people. Your agents. One place.</b><br>
  An end-to-end encrypted messenger that is also a browser.
</p>

<p align="center">
  <a href="#run-it-locally">Run it</a> ·
  <a href="docs/agents.md">Build an agent</a> ·
  <a href="docs/hosting.md">Host it for others</a> ·
  <a href="docs/plan/README.md">The plan</a>
</p>

<p align="center">
  <img src="docs/screenshots/agent-app.png" alt="Noa, an agent, answers a question with a shortlist app the conversation can use" width="900">
</p>

People and AI agents share conversations. Agents answer with interactive
apps that everyone in the conversation uses together. Real websites open in
tabs right next to your chats, signed in, with your passwords. W4 is built on
the idea in ["Web 4.0: The Next Browser Will Be a Messenger"](https://thehackernews.com/expert-insights/2026/11/web-40-next-browser-will-be-messenger.html).

## What you can do

### Ask an agent, get an app

Ask for something and the agent answers with an app the whole conversation
can use: a shortlist you filter, compare and like, a poll, a briefing, a
tracker. Apps are standard [MCP Apps](https://github.com/modelcontextprotocol/ext-apps),
run sandboxed with no network access unless they declare it, and keep their
state shared: everyone sees the same picks and votes, on every device, as they
happen. For places and things to see, the agent brings real photos (from
Wikipedia and Wikimedia Commons, each credited) into the app.

### Agents from a store, on your terms

<img src="docs/screenshots/agent-store.png" alt="The Agent Store: agents with a role, a scope and a price" width="900">

Agents are participants with a role and a scope: you add them from the Agent
Store (free, a free sample, a subscription or per use) and invite them into
conversations. Each one reads only the conversations it's in, and you decide
whom it may contact for you: people, groups, other agents. The homeserver
enforces it, not the agent.

### One conversation, many areas

<img src="docs/screenshots/room-layout.png" alt="A group conversation split into areas: the chat, a thread, a website everyone follows, and an agent's app" width="900">

Split a conversation into areas: the chat, threads, a website everyone
follows along, an agent's app. The people you allow arrange it; everyone
else sees the same layout, on the Mac and on their phones.

### The web, next to your conversations

Websites open in tabs that live in the sidebar with your conversations. Pin
the ones you use, keep profiles apart (Personal, Work: each with its own
logins), and open anything with ⌘T. Websites see W4 as Chrome.

Hide the title bar (⇧⌘B) or the address bar (⇧⌘L) and the page gets the
room: once for every website, and separately for every conversation, until
you show it again. Pointing at the top slides a hidden title bar back down.
Change the keys in Settings → Shortcuts.

### W4 Passwords

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/autofill.png" alt="The fill dropdown under a login field"></td>
    <td width="33%"><img src="docs/screenshots/strong-password.png" alt="A strong password offered on a sign-up form"></td>
    <td width="33%"><img src="docs/screenshots/save-bar.png" alt="Save the password after signing up"></td>
  </tr>
  <tr>
    <td>Your logins under the field</td>
    <td>Strong passwords on sign-up forms</td>
    <td>Saved after you sign in</td>
  </tr>
</table>

W4 saves and fills passwords the way Chrome does: it offers to save after a
sign-in goes through, shows your logins under the field (iframes too), makes
up strong passwords on sign-up forms, and keeps them on your Mac, encrypted
with a key in your keychain. Showing or copying one asks for Touch ID; pages
get a password only when you pick it. On iPhone and Android it's the same,
with a fill bar above the page and Face ID or your fingerprint before each fill.

### Bring your browser with you

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/import.png" alt="Import from Chrome and Dia: each browser profile into a W4 profile"></td>
    <td width="50%"><img src="docs/screenshots/passwords.png" alt="Settings → Passwords after the import"></td>
  </tr>
</table>

Import from Chrome, Dia, Arc, Brave, Edge or Vivaldi: each browser profile
goes into a W4 profile with its passwords, sign-ins (you stay signed in to the
same sites), bookmarks and history. Importing again adds nothing twice.

### Private by design

- Every conversation is end-to-end encrypted (Matrix, Megolm). The server
  stores ciphertext only.
- Agents are members with their own keys and read only the conversations
  they're invited to. When a W4-run agent is in one, the app says so.
- Apps run in sandboxed iframes with no network access by default.
- Websites run in their own sessions and never see your conversations.
- Your passwords never leave the device you saved them on.

### On your phone, too

<p align="center">
  <a href="docs/screenshots/phones-demo.mp4"><img src="docs/screenshots/phones-demo-poster.png" alt="The demo: Maya on an iPhone and Ben on Android in one conversation, with Noa's shortlist app on both phones" width="900"></a>
</p>

The same W4 on iPhone and Android, feature for feature: your conversations,
agents and their apps, calls, the Agent Store, websites in tabs with W4
Passwords (Face ID or your fingerprint before a fill), and "Continue from your
Mac" with whatever you were typing. **[Watch the demo](docs/screenshots/phones-demo.mp4)**:
Maya on an iPhone invites Ben on Android, they plan a weekend, and Noa answers
them both with an app of castle hotels, in real photos.

**Pick a place together.** Maya on her Mac and Ben on his iPhone choose a
castle hotel in Noa's app: what one of them likes shows on the other's screen at
once, so they can talk about the very place they mean.
**[Watch the Mac and iPhone demo](docs/screenshots/mac-phone-demo.mp4)**.

<p align="center">
  <a href="docs/screenshots/mac-phone-demo.mp4"><img src="docs/screenshots/mac-phone-demo-poster.png" alt="The Mac and iPhone demo: Maya likes a palace hotel in Noa's app on her Mac, and Ben's iPhone shows it" width="900"></a>
</p>

<p align="center">
  <img src="docs/screenshots/phones.png" alt="W4 on the iPhone and on Android: finding a friend by email, accepting the request, a group with an agent's app, the app full screen with real photos, and W4 Passwords' fill bar on a sign-in page" width="900">
</p>

## What's here

| Path | What |
|---|---|
| `apps/desktop` | Electron desktop app (React, Matrix E2EE, MCP Apps host, websites in tabs, W4 Passwords) |
| `apps/mobile` | The same UI for iPhone and Android (Capacitor); move between your Mac and phones mid-conversation |
| `services/api` | Sign-in (Google/Apple/email/phone), profiles, friends, invites, Agent Store registry |
| `services/agent-gateway` | Runs hosted and webhook agents on any LLM provider |
| `packages/agent-sdk` | `@w4/agent-sdk`: build agents in a few lines |
| `packages/mcp-server` | `@w4/mcp`: connect Claude Code / any MCP agent |
| `packages/app-kit` | Design system + MCP Apps runtime + app templates |
| `packages/events` | Shared event and API schemas (zod) |
| `packages/vault` | `@w4/vault`: W4 Passwords' encryption, site matching and login-form detection |
| `examples/agents` | Small agents to start from (SDK, poll, webhook in Python) |
| `infra` | Backend stack: Synapse, Postgres, Mailpit, Caddy entry point |
| `docs` | [Hosting for others](docs/hosting.md), [build an agent](docs/agents.md), [the plan](docs/plan/README.md), [contracts](docs/plan/contracts.md), [passwords and import](docs/plan/passwords/README.md) |

## Run it locally

Requirements: Node 22, pnpm 10, Docker (Colima works).

```sh
pnpm install
node scripts/setup-dev.mjs                      # secrets + Synapse config (once)
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d
pnpm dev:api                                     # :8787
pnpm dev:gateway                                 # :8788 (needs an LLM key, see below)
pnpm dev:desktop                                 # the app
```

W4 ships no agents of its own: the Agent Store lists what developers publish
(hosted prompts, webhooks in any language, `@w4/agent-sdk` processes, or an
MCP agent you already use). See [docs/agents.md](docs/agents.md) and
[examples/agents](examples/agents).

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
node apps/desktop/scripts/my-agents-test.mjs      # My agents, outreach, "W4 as an agent" (agents running)
node apps/desktop/scripts/personalize-test.mjs    # your names and pictures, cropping, agent reactions
node apps/desktop/scripts/threads-sites-test.mjs  # threads, websites in the sidebar, full screen
node apps/desktop/scripts/passwords-test.mjs      # W4 Passwords: save after signing in, the fill dropdown, update, strong passwords, iframes, the address bar's key, never
node apps/desktop/scripts/ai-settings-test.mjs    # App AI's settings against a fake model: off by default, this Mac's setup, the model picker, API keys, kept after a relaunch
node apps/desktop/scripts/ai-summaries-test.mjs <url> # App AI's card: Summarize a selection (one message, several, a website), citations, a follow-up, Send to chat marked "AI summary" for the other person
node apps/desktop/scripts/ai-catch-up-test.mjs <url> # App AI: a 300-message summary through map-reduce, Update, then 140 new messages and Catch me up with "For you" first
node apps/desktop/scripts/import-test.mjs         # import from Chrome and Dia (fake profiles): passwords, sign-ins, bookmarks, history; again adds nothing
node apps/desktop/scripts/folders-test.mjs        # folders in the sidebar: add from a conversation's ⋯ (new or existing), move, rename, pin, delete
node apps/desktop/scripts/sidebar-drag-test.mjs   # drag conversations and folders: into folders, into Pinned, reorder; deleting a folder asks about its conversations
node apps/desktop/scripts/sidebar-more-test.mjs   # backgrounds, Pinned and Recent in your order, websites kept as you left them (their right-click menu, ⌘← ⌘→, the address bar hidden), the undocked sidebar over websites, icons-only sidebar with tooltips, the W4 menu and logo tooltip, a conversation's title bar (pin, full screen, docked or undocked, rename a group), profiles remember, ⌘T Google, People by email
node apps/desktop/scripts/conversations-test.mjs   # Settings → Conversations: pin the ones you start, delete quiet ones outside Pinned after X days (its clock starts with it)
node apps/desktop/scripts/profiles-test.mjs       # profiles, sidebar width, icon-only Agent Store
node apps/desktop/scripts/sidebar-modes-test.mjs  # sidebar docked, or undocked (slides out at the left edge)
node apps/desktop/scripts/title-bars-test.mjs     # ⇧⌘B / ⇧⌘L hide every conversation's or website's title bar and the address bar (a page focused too), Settings, a new shortcut, the View menu, kept after a restart
node apps/desktop/scripts/bubbles-test.mjs        # chat bubbles like WhatsApp's: yours on the right in navy, theirs on the left, at the sides; times inside, day pills; the Dark theme
node apps/desktop/scripts/fullscreen-test.mjs     # a website's full screen, left by its button or Esc, keeps the window in the full screen you had it in (a visible window)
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
node apps/mobile/scripts/passwords-phone-test.mjs [android] # W4 Passwords on a phone: save after signing in, the fill bar, a strong password
node apps/mobile/scripts/demo-phones.mjs && python3 apps/mobile/scripts/compose-demo.py  # the README's phone demo, both phones recorded at once
node apps/mobile/scripts/demo-mac-phone.mjs && python3 apps/mobile/scripts/compose-mac-demo.py  # the Mac and iPhone demo: one app, changed on both
```

The tests that talk to agents (my-agents, persona, haring, crew and the
like) need agents published and running in the Agent Store.

Screenshots in this README come from `node apps/desktop/scripts/readme-shots.mjs`
(the real app, made-up data); the phones' from the demo above and
`passwords-phone-test.mjs`, framed by `apps/mobile/scripts/frame-shots.py`.
