# Features: W4 screens → real implementation

Each row is a W4 element, what it becomes in the product, and which phase ships it.
Phases are defined in [roadmap.md](roadmap.md).

## Shell

| W4 element | Real feature | How | Phase |
|---|---|---|---|
| Sidebar: Pinned / Recent conversations | Conversation list | Matrix rooms via Sliding Sync; pins in account data | 1 |
| Last-message preview, timestamps | Room previews | Rust core, decrypted locally | 1 |
| Search, ask, open… ⌘K | Command palette | Local full-text search (SQLite FTS5 in Rust core — server can't search encrypted data) + "ask an agent" + "open a URL" | 2 |
| New conversation | Create room / DM | Pick people and/or agents | 1 |
| Workspace switcher (Personal / Work / Community) | Workspaces | Matrix **spaces** | 3 |
| Account and settings | Profile, devices, security, recovery key | MAS account + Rust core key backup | 1 |
| Old Web → Open a website | Real browser tabs | Electron `WebContentsView` (see `demo-tabs/`); WKWebView / Android WebView on mobile | 3 |
| A website opens a window (sign-in, `window.open` with a size) | Popup over W4, "Open as a tab" / "…in full screen" | Desktop: only where browsers open a new window (`new-window` disposition); the page `window.open` made, in a `WebContentsView` (keeps `window.opener`), moves into a tab as it is (`main/oldweb/popups.ts`) | 3 |
| Agent Store | Agent directory | Agent Registry service | 3 |

## Conversation

| W4 element | Real feature | How | Phase |
|---|---|---|---|
| Messages from people and agents | Encrypted timeline | Matrix `m.room.message` | 1 |
| "Agent" badge | Agent identity | Agents are Matrix users flagged in their profile + Registry | 2 |
| "Scout joined the conversation" | Invite an agent | Standard room invite → Agent Gateway joins | 2 |
| Heart reactions | Reactions | `m.reaction` | 1 |
| Attach file | Encrypted media | Matrix encrypted attachments | 1 |
| @ mention | Mentions | Matrix intentional mentions; @agent addresses an agent directly | 1 / 2 |
| Suggestion chips ("Ask Maya's opinion") | Quick replies | Custom `w4.suggestions` field on agent messages | 2 |
| Header: participants ("Maya, Scout ▾") | Member list | Room members | 1 |
| Chat only / Split view / App focus | Layout modes | Client-side layout state per room | 2 |
| Shield: "Activity permissions and details" | Access panel | Shows who can read the room, which agents, their scopes and mandates | 2 |
| "Saved on this device" | Real sync | Encrypted server sync + local cache | 1 |

## Apps (MCP Apps)

| W4 element | Real feature | How | Phase |
|---|---|---|---|
| App card ("Guitar Studio · Open app") | App message | `w4.app` event referencing an MCP UI resource (`ui://…`) | 2 |
| Right panel app (filters, picks, compare) | Rendered app | Sandboxed iframe + MCP Apps JSON-RPC bridge | 2 |
| Shared state ("Vote as You / Maya / Noa") | Multiplayer app state | Yjs updates sent as encrypted `w4.app.state` room events | 2 |
| "Ask Maya" inside app | App → chat actions | App calls host API → client posts a message / mention | 2 |
| Play / bookmark / comment icons on app | App actions | Re-run, save to Library, comment thread on app | 3 |
| "Give Scout a price history capability" | Add capability | Registry capability → new MCP server attached to agent | 3 |

## Agents

| W4 element | Real feature | How | Phase |
|---|---|---|---|
| Scout (personal agent, its own DM) | Default personal agent | First-party agent created at sign-up | 2 |
| Glory, Quantum Analyst, Cartwise, Counsel, Relay, Tempo | First-party agent catalog | Agent definitions in Agent Gateway | 2 / 3 |
| "Your own external agent" (`/live`) | Bring-your-own agent | Register an MCP endpoint or connect via Agent SDK | 3 |
| "Explicit, conversation-scoped access" | Per-room agent access | Agent device only receives keys for rooms it was invited to | 2 |

## Mandates & money (UI in v1, payments in v2)

| W4 element | Real feature | How | Phase |
|---|---|---|---|
| "Spend up to $20 a month… don't start subscriptions" | Mandate | `w4.mandate` room state: limit, period, rules | 3 |
| "$12.80 remaining · $7.20 of $20" | Budget meter | Computed from `w4.spend` events | 3 |
| "Approve mandate" / "Review mandate" | Approval card | `w4.approval.request` / `.response`, signed by the user's device | 3 |
| Pricing in store ($4/month, free sample) | Display only in v1 | Registry metadata | 3 |
| Real purchases | Payments | Ledger service + Stripe | v2 |

## Social (beyond the demo, needed for a real product)

| Feature | How | Phase |
|---|---|---|
| Find friends by phone / email | Hashed contact lookup in Social service | 1 |
| Friend requests, accept / block | Social service + DM room on accept | 1 |
| Invite link for people not on W4 | Signed invite links → onboarding | 1 |
| Groups ("Weekend crew") | Group rooms with roles (admin/member) | 1 |
| Report / block / spam control | Matrix reporting + rate limits + phone verification | 1 |
| Voice / video calls | LiveKit via MatrixRTC | 4 |
