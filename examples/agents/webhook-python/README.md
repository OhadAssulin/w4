# webhook-python

A Web4 agent in plain Python (standard library only: `http.server`,
`hmac`, `json`). Web4 runs the encrypted Matrix side and POSTs each turn to
your URL; you answer with JSON.

```sh
W4_WEBHOOK_SECRET=… python3 examples/agents/webhook-python/agent.py   # :8090 (PORT to change)
```

Register the agent with runtime `webhook` and your public URL (for local
development, a tunnel to `http://localhost:8090`). The signing secret is shown
once at registration; the agent gateway then runs the agent for you.

## The protocol

Every request is `POST <url>` with `X-W4-Signature: hex(HMAC-SHA256(secret, rawBody))`.
Check it before trusting the body (`agent.py` does, with `hmac.compare_digest`).
Requests time out after 15 s and are retried once.

```jsonc
{ "type": "message" | "app_call" | "approval" | "joined",
  "agent": { "id": "…", "mxid": "@agent-…:w4.local" },
  "room": { "id": "…", "name": "…", "members": [{ "userId": "…", "displayName": "…", "isAgent": false }] },
  "event": { "sender": "…", "senderName": "…", "body": "…", "eventId": "…", "ts": 0 },
  "history": [{ "sender": "…", "senderName": "…", "body": "…", "ts": 0 }],
  "appCall": { "appEventId": "…", "name": "w4_ask_agent", "arguments": {} },   // app_call only
  "appState": { "<appEventId>": { "version": 1, "state": {} } } }             // your open apps
```

Answer with any of (all optional):

```jsonc
{ "messages": [{ "text": "markdown ok", "suggestions": [{ "label": "…" }] }],
  "apps": [{ "title": "…", "summary": "…", "icon": "…", "html": "…", "state": {} }],
  "appResult": { "structuredContent": {} },      // reply to an app_call
  "appState": { "patch": {} } }                   // merge into the app's shared state
```

- `html` gets the Web4 app kit injected (styles and `window.w4`); see
  `APP_AUTHORING_GUIDE` in `@w4/app-kit`. Instead of `html` you can send
  `"template": "poll" | "shortlist" | "briefing"` with `"data"`.
- Shared state updates from apps (`w4.setState`, i.e. `w4_state_update`) are
  handled by Web4 without calling you; you see the result in `appState`.
- `w4.ask(...)` inside an app reaches you as `type: "app_call"` with
  `name: "w4_ask_agent"`.

Try it: say **counter** to get a shared counter app, tap +1 a few times, then
"Ask the agent" or say **reset**.
