// What the iPhone and Android harnesses share: a tiny website for the Old Web
// steps, the default phone tour, and the small server the app (built with
// VITE_W4_HARNESS_URL) fetches its steps from, reports each result to, and asks
// for screenshots ("shot:<name>").
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "../../../desktop/scripts/lib/duo.mjs";

/** Where the app fetches its steps (W4_HARNESS_PORT: another, to drive two phones at once). */
export const HARNESS_PORT = Number(process.env.W4_HARNESS_PORT ?? 5199);

/** A one-page site on a free port; `{SITE}` in a steps file means its address. */
export async function startTestSite(phone) {
  const site = createServer((_q, r) =>
    r.writeHead(200, { "content-type": "text/html" }).end(`<title>W4 Test Site</title><meta name=viewport content='width=device-width'><body style='font:18px system-ui;padding:24px'><h1>W4 Test Site</h1><p>Opened inside W4 on ${phone}.</p>`),
  );
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  return { url: `http://localhost:${site.address().port}/`, port: site.address().port, close: () => site.close() };
}

/** Sign up, ask Noa for a shortlist (the app over the chat, then full screen), the open box, a website, call settings. */
export function phoneTour(SITE, tag) {
  const s = Date.now().toString(36).slice(-5);
  const me = { name: "Ava Stone", handle: `ava_${s}`, email: `ava.${tag}.${s}@example.com` };
  return [
    ...signUp(me),
    "shot:1-list",
    "room:Noa",
    "sleep:800",
    "type:Message Noa…=Find me 3 running shoes under $150. Put them in a shortlist app.",
    "key:Enter",
    "sent",
    "wait-el:[data-activity]",
    "shot:2-noa-working",
    "activity-log:90000",
    // On a phone the app shares the screen with the chat as soon as it arrives.
    "wait-el:iframe[title]",
    "wait-el:[data-phone-split='split']",
    "sleep:3000",
    "shot:3-app-and-chat",
    "click:App full screen",
    "wait-el:[data-phone-split='app']",
    "sleep:800",
    "shot:3-app-full-screen",
    "layout:chat",
    "sleep:800",
    "shot:4-chat-with-app-card",
    "js:[...document.querySelectorAll('img')].map((i) => i.src.slice(0, 70) + ' ' + i.naturalWidth + 'px').join(' | ')",
    "go:home",
    "sleep:500",
    "click:Search…",
    "sleep:400",
    "type:Open a person, agent, conversation or website=Sco",
    "sleep:500",
    "completion",
    "shot:5-open-box",
    "key:Escape",
    `open-url:${SITE}`,
    "wait:W4 Test Site",
    "sleep:2500",
    "shot:6-website",
    "go:home",
    "sleep:600",
    "shot:7-list-with-site",
    "go:settings=calls",
    "sleep:1500",
    "shot:8-settings-calls",
    "state",
  ];
}

/**
 * host:gate-open=<name> / host:gate-wait=<name>: two devices in step (a demo, a test),
 * through files in W4_GATES (default /tmp/w4-gates), as the desktop harness's gate steps.
 */
async function gate(action) {
  const [verb, name = ""] = String(action).split(/=(.*)/s);
  if (verb !== "gate-open" && verb !== "gate-wait") return null;
  const dir = process.env.W4_GATES ?? "/tmp/w4-gates";
  const file = join(dir, name.replace(/[^\w.-]/g, "_"));
  if (verb === "gate-open") {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, String(Date.now()));
    return "ok";
  }
  // Within a web view's request timeout: the phone asks again while it says "not yet".
  for (let i = 0; i < 100; i++) {
    if (existsSync(file)) return "ok";
    await new Promise((r) => setTimeout(r, 250));
  }
  return "not yet";
}

/** The steps file given on the command line (with {SITE}), or the default tour. */
export function loadSteps(file, SITE, tour) {
  return file ? JSON.parse(readFileSync(file, "utf8").replaceAll("{SITE}", SITE)) : tour;
}

const FAILED = /→ (not found|no input|timeout|no room|phase is|error:|FAIL|failed:|unknown step|still there)/;

/**
 * Serves `steps` to the app; `routes(req, res, body)` may answer a request first (true when it did);
 * `shoot(name)` takes a screenshot, `host(action)` does
 * a "host:<action>" step (what only the system can do) and returns its result.
 * Resolves `finished` with the failed steps once the app says it's done (or after 15 minutes).
 */
export async function serveSteps({ steps, tag, shoot, host = (a) => `unknown step host:${a}`, port = HARNESS_PORT, routes = null }) {
  let done;
  const failures = [];
  const finished = new Promise((r) => (done = r));
  const server = createServer((req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    // The model APIs' headers too: App AI tests mount a fake model under /llm (`routes`).
    res.setHeader("access-control-allow-headers", "content-type, authorization, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      // Extra routes (a fake model server) answer first.
      if (routes?.(req, res, body)) return;
      const data = body ? JSON.parse(body) : {};
      if (req.url === "/steps") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(steps));
      if (req.url === "/shot") {
        shoot(data.name);
        return res.writeHead(200).end("ok");
      }
      if (req.url === "/host") {
        void (async () => {
          let result;
          try {
            result = (await gate(data.action)) ?? (await host(data.action));
          } catch (err) {
            result = `error: ${err.message}`;
          }
          res.writeHead(200).end(String(result));
        })();
        return;
      }
      if (req.url === "/result") {
        const line = `[${tag}] ${data.step.slice(0, 120)} → ${String(data.result).slice(0, 300)} (${data.ms} ms)`;
        console.log(line);
        if (FAILED.test(line)) failures.push(line);
        return res.writeHead(200).end("ok");
      }
      if (req.url === "/done") {
        res.writeHead(200).end("ok");
        return done(failures);
      }
      res.writeHead(404).end();
    });
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const timeout = setTimeout(() => {
    failures.push("timed out");
    done(failures);
  }, 15 * 60_000);
  return {
    finished: finished.then((f) => {
      clearTimeout(timeout);
      server.close();
      return f;
    }),
  };
}
