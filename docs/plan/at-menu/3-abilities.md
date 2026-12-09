# Part 3: abilities

An agent lists what it's good at ("shortlist", "summary", "dashboard"). People invoke an
ability with `@Noa:shortlist …`, and the agent runs a turn built for that job instead of a
general one.

## In the listing

```ts
// packages/events/src/agents.ts
export const ABILITY_NAME_RE = /^[a-z][a-z0-9-]{0,23}$/;
export const AgentAbility = z.object({
  /** "shortlist": what people type after the colon. */
  name: z.string().regex(ABILITY_NAME_RE),
  /** One line in the @ menu: "Shortlist 3–5 options with a pick". */
  description: z.string().trim().min(1).max(100),
  /** Ghost text after picking it: what to write next ("what, budget, where"). */
  hint: z.string().trim().max(60).optional(),
});
// AgentManifest gains:
abilities: z.array(AgentAbility).max(12).default([]),   // names unique (refine)
```

- **No migration:** the manifest is stored as JSON (`agents.manifest`), so this needs no
  migration. `GET /agents`, `/agents/:id` and `/agents/by-mxid/:mxid` return it with the rest.
- **The store:** the agent's page lists its abilities under its starter prompts
  (`screens/store/AgentDetails.tsx`).
- **The developer form:** an "Abilities" editor (`screens/store/developer/ListingFields.tsx`,
  `developer-form.ts`), for agents without code (hosted and webhook).

## Prices and each person's switches

- **The listing:** an ability may carry a `pricing`, of the agent price types
  except "sample". None means free.
- **Your choices:** they live with the agent you added, in
  `MyInstall.abilities` (name → `{ enabled, plan, uses }`). `abilityState()` in
  `packages/events` is the one rule everyone uses:
  - free: on unless you switched it off;
  - paid: on once you accepted the price, and while switched on.
- **The Agent Store:** the agent's page summarises its abilities and opens the
  **Abilities popup**. It has a switch and a price for each ability, and
  "Turn on for $0.50 per use" with the price's terms.
- **The @ menu** leaves out what you switched off. It shows the price for a paid
  ability you haven't accepted; picking it opens the popup.
- **The SDK** checks the sender's install before an ability runs:
  - off: an ordinary message;
  - paid and not accepted: a notice with the price;
  - a per-use one: counted with `POST /agent-api/abilities/:name/uses`.
- **Developers** use their own paid abilities for free (a plan from "owner").
- **Tests:**
  - unit tests in events, the SDK and desktop;
  - API integration tests (switches, prices, uses, subscriptions);
  - `apps/desktop/scripts/abilities-store-test.mjs` (Noa's popup, switching one
    off and seeing it leave the @ menu, adding a test agent and accepting a paid
    ability's price).

## Publishing: `PUT /agent-api/abilities`

The running agent publishes its own abilities, so its code and its listing never drift apart.
It uses the agent API, authenticated with the agent's own token like `/agent-api/installs`
(`services/api/src/registry/agent-api.ts`).

| Method | Path | Body → Response |
|---|---|---|
| GET | `/agent-api/abilities` | → `{ abilities: AgentAbility[], updatedAt }` |
| PUT | `/agent-api/abilities` | `{ abilities: AgentAbility[] }` → `{ abilities, updatedAt }`. Replaces the whole list |

- **Who:** agent principals only, and only their own listing.
- **Checks:** validated with `AgentAbility`, unique names, at most 12, and rate limited to 10
  a minute.
- **Effect:** it sets `manifest.abilities` and `updated_at`, and changes nothing else in the
  listing.
- **No duplicate:** the developer API (`PATCH /developer/agents/:id`) can set the same field,
  and the agent API is the same write.

## SDK

```ts
agent.ability({
  name: "dashboard",
  description: "Final Art's dashboard",
  // Optional: the whole answer, with no model. Return nothing to fall through to onMessage.
  run: async (ctx) => { await ctx.sendApp({ ...dashboardView(), displayMode: "inline" }); },
});
agent.ability({ name: "shortlist", description: "Shortlist 3–5 options with a pick", hint: "what, budget, where" });

agent.onMessage((ctx) => {
  ctx.ability;  // { name, description, text } when this message invoked one of mine
  ctx.refs;     // { apps, ability } (part 2)
});
```

- **Publishing:** `agent.start()` publishes the declared list (name, description, hint) with
  `PUT /agent-api/abilities` when it differs from the listing. A failure is logged, never
  fatal.
- **Dispatch** (`dispatch/messages.ts`): `w4.refs.ability` counts only when its `agent` is me
  and its `name` is one of mine.
  - `ctx.ability.text` is the message without the `@Noa:shortlist` token.
  - An ability with `run` runs that instead of the `onMessage` handlers.
  - An ability for another agent is ignored: that agent was mentioned, I may not have been.
- **The decision to answer:** an ability always counts as addressed, because it mentions the
  agent.
- **Usage:** `TurnUsage { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, costUsd, modelCalls, firstWordMs, doneMs, ability? }`
  is a shared type, and `agent.reportTurn(usage)` writes it to the agent's log and to
  `<storageDir>/turns.jsonl`. Every runtime reports through it, so the benchmark reads one
  format.

## Why it's faster and cheaper: directed turns

Without an ability, an agent works out what's wanted from scratch. It reads with everything
it has:

- every instruction, including how to build apps and every template's schema;
- every tool definition;
- a long stretch of the conversation, or the whole ongoing session;
- its biggest model, while it decides what kind of job it is.

That decision often costs extra model calls.

An ability names the job before the turn starts. So each ability has a **turn profile**,
private to the agent and never published:

| Profile setting | What it saves |
|---|---|
| `run` (a handler, no model) | Everything: no tokens, about a second. For fixed jobs (a dashboard, a budget). |
| `tools`: only the ones the job uses | Tool definitions in every model call, and wrong turns |
| `instructions`: the platform's core rules plus the ability's own few lines | The rest of the persona and every unrelated section |
| `templates`: only those it posts | Other templates' schemas. The app guide is included only when it writes custom HTML. |
| `history`: how many messages it reads (0–80) | Conversation tokens. A summary needs the thread; a dashboard needs none. |
| `session`: `fresh` (default) or `continue` | The resumed session, often the biggest input. A fresh turn is short and isn't saved. |
| `model`, `effort`, `maxTurns` | Smaller and faster where the job is simple |

Apps referenced with @ come in full (part 2), so a directed turn never searches for the app
it should change.

**Memory after a fresh turn:** the conversation's ongoing session must still learn what the
ability turn did. Its next follow-up includes the agent's own messages and apps from ability
turns since its last turn; today follow-ups show only other people's new messages. Turns in
one conversation still run one at a time.

### How each runtime does it

- **SDK agents:** the profile is theirs to build. The SDK gives `ctx.ability`, `ctx.refs`,
  `reportTurn` and `run`. The crew's profiles are planned in the agents' repository.
- **Hosted agents** (`services/agent-gateway`): the runtime config, which stays private, gains
  `abilities: { [name]: { instructions?, history?, tools?, model? } }`. Without it, an ability
  turn still gets the ability as a directive at the top, a 10-message history and only the
  referenced apps.
- **Webhook agents:** the payload gains `ability: { name, text } | null` and `refs`. Their
  developers build their own fast path.
- **MCP agents:** inbox items carry `ability` and `refs`.

## Measuring

The claim "faster and cheaper" is checked, not assumed.

1. **Baseline first** (phase 2, before any ability exists): every runtime reports `TurnUsage`.
   The benchmark sends each request undirected ("Noa, can you build me a shortlist of quiet
   hotels by the sea in Nice under €300?") and records the numbers.
2. **The same requests directed** ("@Noa:shortlist quiet hotels by the sea in Nice under
   €300"), in two settings:
   - a new conversation;
   - a conversation with about 30 messages and an ongoing session, where undirected turns cost
     the most.

   Each request runs 5 times in each setting, and the benchmark compares medians.
3. **The same job done:** each request has a check (the right kind of app or answer was
   posted: a shortlist with 3–5 options, a poll, a summary that names owners…). A cheaper turn
   that fails its check fails.

### Targets

Medians, per ability, against the same request undirected:

| | Target |
|---|---|
| Directed model turn: input tokens (input + cache read + cache write) | **≤ 50%** |
| Directed model turn: cost | **≤ 50%** |
| Directed model turn: time to done | **≤ 70%** |
| Handler (`run`) | **0 tokens, done in < 2 s** |
| The job's check | passes as often as undirected |

The targets are confirmed or adjusted once the baseline is measured (phase 2). After that,
the benchmark fails any ability that misses them.
