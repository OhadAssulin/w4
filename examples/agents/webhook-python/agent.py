#!/usr/bin/env python3
"""A Web4 webhook agent in plain Python (standard library only).

Web4 runs the encrypted Matrix side for you and POSTs each turn here as
JSON, signed with your webhook secret. Answer with messages, apps, an app
result or a state patch (all optional). Protocol: docs/plan/contracts.md.

    W4_WEBHOOK_SECRET=... python3 agent.py          # listens on :8090
"""
import hashlib
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SECRET = os.environ.get("W4_WEBHOOK_SECRET", "").encode()
PORT = int(os.environ.get("PORT", "8090"))

COUNTER_APP = """
<main class="app stack">
  <p class="eyebrow">Shared counter</p>
  <h1 class="h1" id="count">0</h1>
  <p class="muted" id="who">Nobody has tapped yet.</p>
  <div class="row">
    <button class="btn btn-primary" id="plus">+1</button>
    <button class="btn" id="ask">Ask the agent</button>
  </div>
</main>
<script>
  w4.onState(function (s) {
    document.getElementById("count").textContent = s.count || 0;
    document.getElementById("who").textContent = s.last ? "Last tap: " + w4.nameOf(s.last) : "Nobody has tapped yet.";
  });
  document.getElementById("plus").onclick = function () {
    w4.setState({ count: (w4.state.count || 0) + 1, last: w4.me ? w4.me.userId : null }, "Tapped +1");
  };
  document.getElementById("ask").onclick = function () { w4.ask("What's the count?"); };
</script>
"""


def handle(turn: dict) -> dict:
    """One conversation turn in, the agent's response out."""
    kind = turn["type"]
    event = turn.get("event", {})
    if kind == "joined":
        return {"messages": [{"text": "Hi! I'm a Python webhook agent. Say **counter** for a shared app.",
                              "suggestions": [{"label": "counter"}]}]}
    if kind == "app_call":
        call = turn["appCall"]
        state = turn.get("appState", {}).get(call["appEventId"], {}).get("state", {})
        if call["name"] == "w4_ask_agent":
            count = state.get("count", 0)
            return {"messages": [{"text": f"The counter is at **{count}**."}],
                    "appResult": {"structuredContent": {"count": count}}}
        return {"appResult": {"content": [{"type": "text", "text": f"Unknown tool {call['name']}"}], "isError": True}}
    if kind == "message":
        text = event.get("body", "").strip().lower()
        if "counter" in text:
            return {"messages": [{"text": "Here's a counter everyone in this room shares."}],
                    "apps": [{"title": "Shared counter", "summary": "Tap to count together",
                              "icon": "plus", "html": COUNTER_APP, "state": {"count": 0}}]}
        if "reset" in text:
            return {"messages": [{"text": "Counter reset."}], "appState": {"patch": {"count": 0, "last": None}}}
        name = event.get("senderName") or "there"
        return {"messages": [{"text": f"Hi {name}! You said: {event.get('body', '')}",
                              "suggestions": [{"label": "counter"}, {"label": "reset"}]}]}
    return {}


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802 (http.server naming)
        raw = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        expected = hmac.new(SECRET, raw, hashlib.sha256).hexdigest()
        if not SECRET or not hmac.compare_digest(expected, self.headers.get("X-W4-Signature", "")):
            self.send_response(401)
            self.end_headers()
            return
        try:
            body = json.dumps(handle(json.loads(raw))).encode()
        except Exception as exc:  # never leak a stack trace to the caller
            print("turn failed:", exc)
            self.send_response(500)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        print("webhook:", fmt % args)


if __name__ == "__main__":
    if not SECRET:
        raise SystemExit("Set W4_WEBHOOK_SECRET to the secret shown when you registered the agent.")
    print(f"Webhook agent listening on http://localhost:{PORT}")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
