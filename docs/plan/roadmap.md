# Roadmap

Time estimates assume a small team: 2 full-stack/TS engineers, 1 Rust/Matrix
engineer, 1 designer (part-time), plus heavy AI-assisted development.
Adjust them to the actual team.

## Repository layout

```
chatush/
├── apps/
│   ├── desktop/          # Electron main + React renderer (Web4 UI)
│   └── mobile/           # React Native (phase 5)
├── packages/
│   ├── core-rs/          # Rust: matrix-rust-sdk wrapper, napi-rs + UniFFI bindings
│   ├── ui/               # Design tokens + React components
│   ├── events/           # w4.* event schemas (zod) shared by client & services
│   ├── app-host/         # MCP Apps iframe host + JSON-RPC bridge + Yjs state
│   └── agent-sdk/        # @w4/agent-sdk for bring-your-own agents
├── services/
│   ├── social/           # friends, discovery, invites
│   ├── phone-auth/       # OIDC provider for SMS login (plugs into MAS)
│   ├── agent-gateway/    # agent runtime, LLM adapters, BYO bridge
│   └── registry/         # Agent Store
├── infra/                # docker-compose (dev), Terraform/Helm (prod)
├── demo-tabs/            # existing tabs prototype (folds into apps/desktop)
└── docs/plan/
```

Tooling: pnpm workspaces + Turborepo, Cargo workspace, TypeScript strict,
ESLint (max 500 lines per file), Vitest, Playwright for Electron end-to-end tests, GitHub Actions.

## Phase 0: Foundations (2 weeks)

- Monorepo, CI, lint and format setup.
- `infra/docker-compose.yml`: Synapse, MAS, Postgres, Redis, Sygnal.
- Rust core spike: log in, Sliding Sync, send/receive in an **encrypted**
  room from Electron. Measure cold start and room-list latency.
- Design tokens extracted from Web4; Storybook with the first components.
- **Exit criteria:** two desktop instances chatting with E2EE through the local stack.

## Phase 1: Real messenger (6 weeks)

- Sign-up: Google, Apple, email magic link, phone (Phone Auth service).
- Onboarding: profile, recovery key, device verification (QR).
- Web4 shell: sidebar, conversation view, composer, reactions, files, mentions.
- Social: contact discovery, friend requests, invite links, groups, block/report.
- Push notifications (desktop native; Sygnal ready for mobile).
- **Exit criteria:** 20 internal users use it daily instead of WhatsApp for one group.

## Phase 2: Agents and apps (6 weeks)

- Agent Gateway: application service, agent encryption devices, model-agnostic LLM layer.
- Scout as the default personal agent; Glory for group planning.
- `w4.app` events, MCP Apps host, split view / app-focus layouts.
- Shared app state with Yjs (votes, filters, picks sync live).
- Suggestion chips, ⌘K palette with local search, shield / permissions panel.
- **Exit criteria:** the "My next guitar" and "Weekend crew" scenarios
  work for real, with real people and live data.

## Phase 3: Platform (5 weeks)

- Agent Store: Registry service, agent and capability manifests, install/invite flow.
- Bring-your-own agents: MCP endpoint registration + `@w4/agent-sdk`.
- More first-party agents: Quantum Analyst, Relay, Tempo.
- Mandates and approvals UI + data model (no money moves).
- Workspaces (Personal / Work / Community) as Matrix spaces.
- Old Web tabs integrated in the shell, with opt-in agent page access.
- **Exit criteria:** an outside developer connects their own agent in under 15 minutes.

## Phase 4: Calls and beta hardening (4 weeks)

- Voice/video with LiveKit through MatrixRTC (1:1 and group).
- Auto-update, crash reporting, performance budgets.
- Security review and penetration test; privacy policy and terms.
- **Exit criteria:** closed beta (~500 users), desktop for macOS + Windows.

## Phase 5: Mobile (8–10 weeks, can start mid-phase 3)

- React Native app on the shared Rust core (UniFFI).
- Chat, apps (WebView-hosted MCP Apps), push with encrypted notification
  previews (iOS Notification Service Extension), calls.
- App Store review: present apps as conversation content (HTML mini-apps),
  not downloadable native code. Check Apple guideline 4.7 early.

## v2

- Ledger + Stripe: real agent purchases inside mandates, receipts, refunds.
- Agent marketplace payouts for third-party agents.
- Federation, so other Matrix servers can talk to Web4 users.

## Key risks

| Risk | Mitigation |
|---|---|
| Trust: first-party agents can read rooms they're in | Clear disclosure in the shield panel; Agent SDK for privacy-first users; secure-hardware (TEE) agents later |
| MCP Apps spec still changing | Isolate it behind `packages/app-host`; follow the spec closely |
| Matrix E2EE edge cases (key sharing, "unable to decrypt") | Use matrix-rust-sdk (the most mature crypto); a test suite with many devices |
| SMS cost and fraud | Twilio Verify fraud guard, per-country rate limits, prefer Google/Apple |
| Generated-app security | Strict sandbox + CSP, network allowlist, no same-origin |
| Synapse scale | Workers from day one; evaluate a lighter homeserver later if needed |

## Next step

Start **Phase 0**: monorepo scaffold + docker-compose stack + Rust core
encrypted-chat spike in Electron.
