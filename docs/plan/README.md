# Chatush — Build Plan for W4 (real product)

Goal: ship the W4 concept
(https://orbit-browser-messenger-ohad.mrohad967399.chatgpt.site/) as a real,
end-to-end encrypted messenger-browser. People and agents share conversations,
agents reply with interactive apps (MCP Apps), and real websites open in tabs.

Based on: "Web 4.0: The Next Browser Will Be a Messenger" (The Hacker News, Nov 2026).

## Decisions so far

| Topic | Decision |
|---|---|
| Platforms | **Desktop first (Electron, macOS + Windows), then iOS/Android.** No web app in v1 |
| Sign-up | **Google / Apple, email magic link, phone number (SMS)** |
| Agents in v1 | **First-party agents (Scout, Glory, …) + bring-your-own agents over MCP** |
| Money | **Mandates and approvals in the UI and data model; no real payments until v2** |
| LLM | **Model-agnostic** provider layer |
| Messaging | **Matrix** (Synapse + Sliding Sync), end-to-end encrypted by default |
| Calls | **LiveKit** via MatrixRTC (later phase) |
| Client core | **Rust** (matrix-rust-sdk) shared by desktop (napi-rs) and mobile (UniFFI) |
| Look & feel | **Match W4 exactly** — see [design-system.md](design-system.md) |

## Documents

- [features.md](features.md) — every W4 screen mapped to a real feature
- [architecture.md](architecture.md) — system design, services, data flow, security
- [design-system.md](design-system.md) — visual tokens extracted from W4
- [roadmap.md](roadmap.md) — phases, milestones, team, risks
- [okta-sso.md](okta-sso.md) — Okta sign-in: research, chosen design and build plan
- [room-layouts.md](room-layouts.md) — split a conversation into areas (chats, websites, agents' apps), edited by the people you allow
- [ai/](ai/README.md) — App AI: your own model (an API key, or this Mac's LiteLLM/Bedrock setup; GPT or Claude) for summaries, Catch me up, Translate and Explain, Rewrite and Draft a reply, action items as a shared checklist; all behind one switch
- [passwords/](passwords/README.md) — browser like Chrome: import from Chrome/Dia/Arc, W4 Passwords with autofill, end-to-end encrypted sync to your phones, 1Password in the same dropdown
- [at-menu/](at-menu/README.md) — the @ menu: @ an app and its agent changes it where it lives (in place, with Undo); @ an agent's ability (`@Noa:shortlist`) for a directed turn that's faster and cheaper, published through the agent API and measured

## One-paragraph architecture

The Electron app renders the W4 UI in React. A Rust core handles sync,
encryption and a local SQLite cache. The backend is a Matrix homeserver
(it only ever stores ciphertext), with Matrix Authentication Service (MAS)
for sign-in. Around it sit a few services we own: **Social** (friends,
contact discovery), **Agent Gateway** (runs agents as encrypted room
members and bridges bring-your-own agents), **Agent Registry** (the Agent
Store) and, in v2, **Ledger** (real payments). Agent replies can include an
MCP App: HTML rendered in a sandboxed frame, with its shared state stored
as encrypted room events so every participant sees the same app.

## Implementation status (2026-12-02): phases 0–3 built

| Phase | Status | Verified by |
|---|---|---|
| 0. Foundations | Done: monorepo, Docker stack (Synapse/Postgres/Mailpit), shared contracts | `pnpm typecheck && pnpm lint && pnpm test` (271 tests) |
| 1. Real messenger | Done: email/phone sign-in (Google/Apple wired, need credentials), onboarding with recovery key, encrypted DMs and groups, friends, invites, blocks, live social events, notifications | `pnpm --filter @w4/api smoke`, `node apps/desktop/scripts/verify-e2e.mjs` |
| 2. Agents and apps | Done: gateway with 7 first-party agents, model-agnostic LLM layer, MCP Apps host, shared multiplayer app state, suggestions, ⌘K, permissions panel | `node scripts/e2e-agent.mjs` (real LLM) |
| 3. Platform | Done: Agent Store, four ways to build agents (hosted, webhook, SDK, MCP), mandates and approvals (no money moves), workspaces, Old Web tabs | `node packages/mcp-server/test/e2e.mjs`, [docs/agents.md](../agents.md) |

### Deliberate deviations from this plan
- **Client crypto:** matrix-js-sdk with its Rust crypto (WASM) instead of a native
  matrix-rust-sdk core. Same crypto code; a native core can replace it behind
  `apps/desktop/src/renderer/src/core/`.
- **Sign-in:** the W4 API issues Synapse JWT logins instead of running MAS.
- **Sync:** classic sync with lazy-loaded members (first sync 80–220 ms locally);
  sliding sync when room counts make it worthwhile.
- **Workspaces:** per-user account data (`w4.sidebar`), not shared Matrix spaces.

### Known gaps before a public beta (phase 4 work)
- The API's realtime event bus and rate limits are in-memory: move to Postgres
  LISTEN/NOTIFY or Redis before running more than one API instance.
- Approvals check the sender but not that the sender's device is cross-signing verified.
- Google/Apple sign-in and Twilio SMS are tested only against fakes.
- Signing out other devices needs re-authentication, which JWT-only login doesn't support yet.
- Dark mode (everything uses CSS variables), voice/video calls (LiveKit), mobile apps.
