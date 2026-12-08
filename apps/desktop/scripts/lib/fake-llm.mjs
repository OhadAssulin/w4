// A fake model server for App AI harness runs: LiteLLM's /v1/model/info, OpenAI's and Anthropic's
// /v1/models, and streamed /v1/chat/completions, /v1/responses and /v1/messages. Text replies stream in
// pieces; structured replies answer by schema name. Every request is logged (GET /__log) so a test can
// check what left the app, and nothing else.
//
//   import { startFakeLlm } from "./lib/fake-llm.mjs";   const llm = await startFakeLlm();   llm.url, llm.log
//   or mount it in another server: const llm = fakeLlm({ prefix: "/llm" }); if (llm.handle(req, res, body)) return;
import { createServer } from "node:http";

export const FAKE_TOKEN = "fake-proxy-token";
/** Keys starting with this are rejected (401). */
export const BAD_KEY = "sk-bad";

const MODEL_INFO = [
  ["bedrock-claude-sonnet-5-5", "bedrock/global.anthropic.claude-sonnet-5-5", "chat"],
  ["bedrock-claude-sonnet-5", "global.anthropic.claude-sonnet-5", "chat"],
  ["bedrock-claude-haiku-5-5", "bedrock/global.anthropic.claude-haiku-5-5", "chat"],
  ["bedrock-claude-opus-5-5", "global.anthropic.claude-opus-5-5", "chat"],
  ["bedrock-batch-claude-opus-4-8", "bedrock/us.anthropic.claude-opus-4-8", "batch"],
  ["openai-gpt-6-2-sol", "bedrock_mantle/openai.gpt-6.2-sol", "responses"],
  ["openai-gpt-6-astra", "bedrock_mantle/openai.gpt-6-astra", "responses"],
  ["gpt-5.6-terra", "bedrock_mantle/openai.gpt-5.6-terra", "responses"],
];

/** Canned structured answers, by the schema's name. */
const JSON_REPLIES = {
  translation: { from: "Hebrew", text: "Meeting on Friday at 10 by the museum" },
  reply_options: { options: [{ label: "Yes, works", text: "Yes, that works for me!" }, { label: "Not today", text: "Can't today, maybe tomorrow?" }, { label: "Ask when", text: "What time were you thinking?" }] },
  action_items: {
    items: [{ what: "Book the venue", who: "Dana", due: "2026-12-12", ref: 1 }, { what: "Send the invites", who: null, due: null, ref: 2 }],
    events: [{ title: "Planning call", start: "2026-12-11T18:00", end: "2026-12-11T18:30", allDay: false, location: null, ref: 3 }],
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastUser = (messages = []) => {
  const m = [...messages].reverse().find((x) => x.role === "user");
  if (!m) return "";
  return typeof m.content === "string" ? m.content : (m.content ?? []).map((p) => p.text ?? "").join("");
};

export function fakeLlm({ prefix = "", window = 1_000_000, delayMs = 25 } = {}) {
  const log = [];
  /** Text replies, overridable per test: (request) => string. */
  let textReply = (req) => `Fake ${req.model}: the material is about ${(req.material || "nothing").slice(0, 40).replace(/\s+/g, " ").trim()} [1].`;

  const send = (res, status, json) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
  const sse = (res) => res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const write = (res, data, event) => res.write(`${event ? `event: ${event}\n` : ""}data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`);
  const pieces = (text) => text.match(/[\s\S]{1,6}/g) ?? [];

  async function stream(res, text, wrap) {
    sse(res);
    for (const p of pieces(text)) {
      write(res, ...wrap(p));
      await sleep(delayMs);
    }
  }

  function reply(body) {
    const name = body.response_format?.json_schema?.name ?? body.text?.format?.name ?? body.tool_choice?.name;
    const material = /<material[^>]*>\n([\s\S]*?)\n<\/material>/.exec(lastUser(body.messages ?? body.input))?.[1] ?? "";
    return name ? JSON.stringify(JSON_REPLIES[name] ?? {}) : textReply({ model: body.model, material, body });
  }

  function authorized(req) {
    const bearer = req.headers.authorization?.replace(/^Bearer /, "");
    const key = req.headers["x-api-key"] ?? bearer;
    return key && !key.startsWith(BAD_KEY);
  }

  /** Answers a request (already known to be under `prefix`). */
  function answer(req, res, path, raw) {
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    if (path === "/__log") return send(res, 200, log);
    if (path === "/__reset") {
      log.length = 0;
      return send(res, 200, {});
    }
    const body = raw ? JSON.parse(raw) : {};
    const schema = body.response_format?.json_schema?.name ?? body.text?.format?.name ?? body.tool_choice?.name ?? null;
    const auth = req.headers["x-api-key"] ? "x-api-key" : req.headers.authorization ? "bearer" : null;
    const browser = req.headers["anthropic-dangerous-direct-browser-access"] === "true";
    log.push({ method: req.method, path, model: body.model ?? null, schema, auth, browser, user: lastUser(body.messages ?? body.input).slice(0, 4000) });
    if (!authorized(req)) return send(res, 401, { error: { message: "invalid key", type: "authentication_error" } });
    if (path === "/v1/model/info") {
      return send(res, 200, { data: MODEL_INFO.map(([model_name, model, mode]) => ({ model_name, litellm_params: { model }, model_info: { mode, max_input_tokens: window } })) });
    }
    if (path === "/v1/models") {
      const anthropic = Boolean(req.headers["x-api-key"]);
      const ids = anthropic ? ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"] : ["gpt-6.2-sol", "gpt-6-astra", "gpt-6-luna", "text-embedding-3-small"];
      return send(res, 200, { data: ids.map((id) => ({ id })) });
    }
    const text = reply(body);
    const end = (data, event) => () => {
      write(res, data, event);
      res.end();
    };
    if (path === "/v1/chat/completions") return void stream(res, text, (p) => [{ choices: [{ delta: { content: p } }] }]).then(end("[DONE]"));
    if (path === "/v1/responses") {
      return void stream(res, text, (p) => [{ type: "response.output_text.delta", delta: p }, "response.output_text.delta"]).then(end({ type: "response.completed" }, "response.completed"));
    }
    if (path === "/v1/messages") {
      const json = Boolean(body.tool_choice);
      const delta = (p) => [{ type: "content_block_delta", index: 0, delta: json ? { type: "input_json_delta", partial_json: p } : { type: "text_delta", text: p } }, "content_block_delta"];
      return void stream(res, text, delta).then(end({ type: "message_stop" }, "message_stop"));
    }
    send(res, 404, { error: { message: `no ${path}` } });
  }

  /** Handles a request under `prefix`; false when it isn't one. */
  function handle(req, res, raw) {
    const path = new URL(req.url, "http://fake").pathname;
    if (!path.startsWith(prefix)) return false;
    answer(req, res, path.slice(prefix.length), raw);
    return true;
  }

  return {
    handle,
    log,
    /** Replace the text answers: (request: { model, material, body }) => string. */
    setTextReply(fn) {
      textReply = fn;
    },
  };
}

/** The headers a web view sends to the model APIs (CORS preflight must allow them). */
export const LLM_CORS_HEADERS = "content-type, authorization, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access";

/** A standalone fake server on 127.0.0.1. */
export async function startFakeLlm(opts = {}) {
  const llm = fakeLlm(opts);
  const server = createServer((req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", LLM_CORS_HEADERS);
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (!llm.handle(req, res, raw)) res.writeHead(404).end();
    });
  });
  await new Promise((r) => server.listen(opts.port ?? 0, "127.0.0.1", r));
  return { ...llm, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
