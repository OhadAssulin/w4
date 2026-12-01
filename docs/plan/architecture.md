# Architecture

## System overview

```
 ┌─────────────────────── Desktop (Electron) ───────────────────────┐
 │  React UI (Web4 design)                                          │
 │   ├─ Sidebar / timeline / composer / Agent Store / settings      │
 │   ├─ App panel: sandboxed iframe per MCP App (JSON-RPC bridge)   │
 │   └─ Old Web: WebContentsView tabs                               │
 │  Rust core (napi-rs addon)                                       │
 │   ├─ matrix-rust-sdk: Sliding Sync, E2EE, key backup             │
 │   ├─ SQLite cache + FTS5 search                                  │
 │   └─ w4 event types (apps, mandates, approvals)                  │
 └───────────────────────────────┬──────────────────────────────────┘
          Mobile (React Native + same Rust core via UniFFI) ─┤
                                                             │ HTTPS / WSS
 ┌───────────────────────────────▼──────────────────────────────────┐
 │  Edge: load balancer, TLS, rate limiting                         │
 ├──────────────────────────────────────────────────────────────────┤
 │  Synapse (+ workers)    MAS (auth)       Sygnal (push → APNs/FCM)│
 │  ciphertext only        Google/Apple/    LiveKit (calls, phase 4)│
 │                         email/phone                              │
 ├──────────────────────────────────────────────────────────────────┤
 │  Our services (TypeScript)                                       │
 │   Social      friends, contact discovery, invite links           │
 │   Agent GW    runs agents as E2EE room members, BYO bridge       │
 │   Registry    Agent Store: agents, capabilities, manifests       │
 │   Ledger      (v2) payments, spend records, Stripe               │
 ├──────────────────────────────────────────────────────────────────┤
 │  Postgres · Redis · S3 (encrypted media) · LLM providers         │
 └──────────────────────────────────────────────────────────────────┘
```

## Client

- **Electron + React + TypeScript.** Builds on the `demo-tabs/` prototype.
  Main process owns windows, tabs and the Rust core; the UI talks to it
  over a typed IPC API (contextBridge, no Node in the renderer).
- **Rust core** (`packages/core-rs`): wraps matrix-rust-sdk. Exposes
  high-level APIs to JS: `roomList()`, `timeline(roomId)`, `send()`,
  `sendAppState()`, `search()`. The same crate compiles for iOS/Android
  via UniFFI (with `uniffi-bindgen-react-native`), the same approach Element X uses.
- **Shared TS packages**: UI components, event schemas, MCP Apps host.
  Mobile reuses logic and design tokens; screens are rebuilt in React Native.

## Identity and sign-up

- **Matrix Authentication Service (MAS)** is the single OIDC login for all clients.
  - Google and Apple: MAS "upstream OAuth providers".
  - Email magic link: MAS email verification flow.
  - Phone: our small **Phone Auth** OIDC provider (Twilio Verify / similar)
    registered in MAS as another upstream provider.
- New user flow: sign in → choose name and avatar → create recovery key
  (shown once, offered to save in the OS keychain) → Scout DM created →
  optional contact sync → land in the Web4 shell.
- Multiple devices: Matrix cross-signing. A new device is verified by
  scanning a QR code from an existing one, or by entering the recovery key.

## Social service

Matrix has rooms and users but no "friends", so we add a small service.

- Contact discovery: the client sends **hashed** phone numbers/emails
  (peppered SHA-256, rate-limited), and the server returns the matching user IDs.
  Raw contact lists are never stored.
- Friend request → accept → encrypted DM room created. Block = Matrix ignore + Social record.
- Invite links: signed token → onboarding → auto friend request + join the room.
- Note: the social graph (who is friends with whom) is visible to the
  server. Message content is not. State this in the privacy policy.

## Agents

### Runtime (Agent Gateway)

- Each agent is a Matrix user registered through an **application service**,
  with its **own encryption device** (matrix-rust-sdk bot).
- An agent only gets room keys for rooms it's invited to. That's the
  technical basis for "explicit, conversation-scoped access".
- **Trust disclosure:** when a first-party agent is in a room, our Agent
  Gateway can decrypt that room. The shield panel shows this
  ("Scout can read this conversation · run by Web4"). Rooms without our
  agents stay unreadable to us.
- Agent loop: room event → context builder (recent timeline, app state,
  mandate) → LLM with tools → messages, app events, approval requests.
- **Model-agnostic**: a provider interface (`generate`, `stream`,
  `toolCall`) with adapters for Anthropic, OpenAI, Google and local models.
  Use the Vercel AI SDK as the base. Each agent definition chooses its model.
- Agent definition = system prompt + model + MCP servers (capabilities) +
  default scope + pricing metadata. Stored in the Registry.

### Bring-your-own agents

Two ways to connect:
1. **MCP endpoint**: the user registers an MCP server URL. Agent Gateway
   creates a Matrix identity for it and handles the room side, passing
   messages through as MCP tool calls. Simplest for developers.
2. **Agent SDK** (`@w4/agent-sdk`): runs anywhere, holds its own
   encryption keys and talks Matrix directly. Web4's servers can't read
   those rooms at all. Best for privacy.

## MCP Apps in conversations

- An agent posts a `w4.app` event:
  `{ app_id, title, summary, resource: "ui://guitar-studio", mcp_server, initial_state }`.
- UI resources (HTML/JS bundles) are fetched by the agent from its MCP
  server and attached as **encrypted media**, so the content is
  end-to-end encrypted and cached.
- The client renders the app in an `iframe sandbox="allow-scripts"` with a
  strict Content Security Policy and no network access by default. It
  communicates through the **MCP Apps JSON-RPC postMessage bridge**:
  - `tools/call` → routed to the agent → its MCP server
  - `ui/message` → posts into the chat ("Ask Maya")
  - `state/update` → shared state
- **Shared state**: a Yjs document per app instance. Updates are sent as
  encrypted `w4.app.state` events, with snapshots every N updates. Every
  member sees the same votes, filters and picks.
- Network access for an app is opt-in per domain and shown in the shield panel.

## Mandates & approvals (v1 = data model + UI)

- `w4.mandate` (room state): `{ owner, agent, limit, currency, period, rules[], status }`.
- `w4.approval.request` → the client shows an approval card.
  `w4.approval.response` is signed by the user's verified device, so an
  agent can't forge an approval.
- v2: the Ledger service checks each spend against the mandate before
  charging through Stripe. `w4.spend` events update the budget meter.

## Old Web

- Desktop: `WebContentsView` tabs with a separate session per profile,
  ad/tracker blocking, and opt-in "let the agent see this page", which
  gives the agent page access through Chromium's DevTools Protocol.
- Mobile: system web view, so no agent page control on iOS.

## Infrastructure

- Dev: `infra/docker-compose.yml` with Synapse, MAS, Postgres, Redis, Sygnal, LiveKit, and our services.
- Prod (initial): one region, managed Postgres + Redis, S3, containers on
  ECS or Kubernetes. Synapse with workers (sync, federation-off, media).
  Federation **off** at launch (simpler abuse control), can be turned on later.
- Observability: OpenTelemetry, Prometheus/Grafana, Sentry (no message
  content in logs).
- Desktop delivery: signed + notarized builds, auto-update (electron-updater).

## Security checklist

- E2EE by default for all rooms; key backup with recovery key.
- Apps: sandboxed iframes, CSP, no same-origin, network allowlist.
- Agents: per-room keys, scopes visible to users, signed approvals.
- Electron: `sandbox: true`, `contextIsolation`, no `nodeIntegration`,
  validate all IPC, separate sessions for Old Web.
- Abuse: rate limits, phone verification for high-volume senders,
  reports include the decrypted messages the reporter chooses to share.
- Third-party penetration test before public launch.
