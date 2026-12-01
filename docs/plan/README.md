# Chatush — Build Plan for Web4 (real product)

Goal: ship the Web4 concept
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
| Look & feel | **Match Web4 exactly** — see [design-system.md](design-system.md) |

## Documents

- [features.md](features.md) — every Web4 screen mapped to a real feature
- [architecture.md](architecture.md) — system design, services, data flow, security
- [design-system.md](design-system.md) — visual tokens extracted from Web4
- [roadmap.md](roadmap.md) — phases, milestones, team, risks

## One-paragraph architecture

The Electron app renders the Web4 UI in React. A Rust core handles sync,
encryption and a local SQLite cache. The backend is a Matrix homeserver
(it only ever stores ciphertext), with Matrix Authentication Service (MAS)
for sign-in. Around it sit a few services we own: **Social** (friends,
contact discovery), **Agent Gateway** (runs agents as encrypted room
members and bridges bring-your-own agents), **Agent Registry** (the Agent
Store) and, in v2, **Ledger** (real payments). Agent replies can include an
MCP App: HTML rendered in a sandboxed frame, with its shared state stored
as encrypted room events so every participant sees the same app.
