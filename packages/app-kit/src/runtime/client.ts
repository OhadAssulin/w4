// The in-iframe W4 app runtime: a minimal, spec-compliant MCP Apps View
// client (protocol 2026-01-26) plus the friendly `window.w4` API.
//
// Why not bundle @modelcontextprotocol/ext-apps? Its self-contained build
// (`app-with-deps`) is ~540 KB, and every app travels inside an encrypted
// Matrix event, so we speak the same JSON-RPC protocol in ~7 KB instead.
// Hosts use the official `AppBridge`; nothing W4-specific is required,
// but a W4 host adds `hostContext.w4 = { me, participants, roomId,
// appEventId }` so apps know who is looking at them.
//
// Kept as plain ES2020 in a string so it runs in any sandboxed iframe and
// the package stays browser-safe (no fs). Do not use backticks inside.

export const MCP_APPS_PROTOCOL_VERSION = "2026-01-26";

/**
 * The runtime as it ships in every app: without its full-line comments, leading
 * indentation and blank lines. Safe because no string here spans lines (no
 * backticks inside), so a line starting with "//" is always a comment.
 */
function compactRuntime(js: string): string {
  return js
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("//"))
    .join("\n");
}

export const W4_APP_RUNTIME = compactRuntime(String.raw`(function () {
"use strict";
if (window.w4 && window.w4.__runtime) return;
var PROTOCOL = "${MCP_APPS_PROTOCOL_VERSION}";
var parentWin = window.parent && window.parent !== window ? window.parent : null;
var boot = window.__W4_BOOT__ || {};
var nextId = 1, pending = {}, pendingPatches = [], listeners = { state: [], input: [], context: [] };
var BAD_KEYS = { "__proto__": 1, "constructor": 1, "prototype": 1 };

function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
function mergePatch(target, patch, me) {
  if (!isObj(patch)) return clone(patch);
  var out = isObj(target) ? Object.assign({}, target) : {};
  Object.keys(patch).forEach(function (raw) {
    var key = raw === "$me" && me ? me : raw;
    if (BAD_KEYS[key]) return;
    if (patch[raw] === null) delete out[key]; else out[key] = mergePatch(out[key], patch[raw], me);
  });
  return out;
}
function emit(kind, a, b) {
  listeners[kind].slice().forEach(function (cb) {
    try { cb(a, b); } catch (e) { console.error("[w4] listener failed", e); }
  });
}
function post(msg) { if (parentWin) parentWin.postMessage(msg, "*"); }
function respond(id, result) { post({ jsonrpc: "2.0", id: id, result: result || {} }); }
function notify(method, params) { post({ jsonrpc: "2.0", method: method, params: params || {} }); }
function request(method, params, timeoutMs) {
  return new Promise(function (resolve, reject) {
    if (!parentWin) { reject(new Error("w4: this app is not connected to a conversation")); return; }
    var id = nextId++;
    var timer = setTimeout(function () { delete pending[id]; reject(new Error("w4: " + method + " timed out")); }, timeoutMs || 45000);
    pending[id] = {
      resolve: function (r) { clearTimeout(timer); resolve(r); },
      reject: function (e) { clearTimeout(timer); reject(e); }
    };
    post({ jsonrpc: "2.0", id: id, method: method, params: params || {} });
  });
}

var w4 = {
  __runtime: "1",
  state: isObj(boot.state) ? clone(boot.state) : {},
  version: typeof boot.version === "number" ? boot.version : 0,
  me: boot.me || null,
  participants: Array.isArray(boot.participants) ? boot.participants : [],
  toolInput: {},
  host: {},
  hostCapabilities: {},
  theme: "light",
  connected: false
};
var authoritative = clone(w4.state);

function recompute(source) {
  var me = w4.me && w4.me.userId;
  var s = authoritative;
  pendingPatches.forEach(function (p) { s = mergePatch(s, p.patch, me); });
  w4.state = isObj(s) ? s : {};
  emit("state", w4.state, { version: w4.version, source: source });
}
function applyResult(result, source) {
  var sc = result && result.structuredContent;
  if (!isObj(sc)) return;
  if (isObj(sc.caller) && !w4.me) w4.me = sc.caller;
  if (Array.isArray(sc.participants)) w4.participants = sc.participants;
  if (!isObj(sc.state)) return;
  var v = typeof sc.version === "number" ? sc.version : w4.version;
  if (v < w4.version) return;
  w4.version = v;
  authoritative = clone(sc.state);
  recompute(source);
}
function applyContext(ctx) {
  if (!isObj(ctx)) return;
  w4.host = Object.assign({}, w4.host, ctx);
  var root = document.documentElement;
  if (ctx.theme === "dark" || ctx.theme === "light") {
    w4.theme = ctx.theme; root.setAttribute("data-theme", ctx.theme); root.style.colorScheme = ctx.theme;
  }
  var styles = ctx.styles || {};
  if (isObj(styles.variables)) Object.keys(styles.variables).forEach(function (k) {
    if (styles.variables[k]) root.style.setProperty(k, styles.variables[k]);
  });
  if (styles.css && typeof styles.css.fonts === "string" && !document.getElementById("w4-host-fonts")) {
    var st = document.createElement("style"); st.id = "w4-host-fonts"; st.textContent = styles.css.fonts;
    document.head.appendChild(st);
  }
  var info = ctx.w4;
  if (isObj(info)) {
    if (isObj(info.me)) w4.me = info.me;
    if (Array.isArray(info.participants)) w4.participants = info.participants;
    if (info.roomId) w4.roomId = info.roomId;
    if (info.appEventId) w4.appEventId = info.appEventId;
  }
  emit("context", w4.host);
  recompute("context");
}
// W4's harness (its tests and demo recordings) pressing what a person would: the
// button (or a checkbox's or radio's label) whose text or label starts with params.text, in the card (an option)
// that mentions params.within; it goes through the app's own handlers, and a
// ripple shows where. Only the host can ask (messages from the parent window).
function pressFor(p) {
  var want = String(p.text || "").trim().toLowerCase(), scope = String(p.within || "").trim().toLowerCase();
  function label(el) { return String(el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase(); }
  var el = [].slice.call(document.querySelectorAll("button,a,[role=button],[role=tab],label")).filter(function (x) {
    if (!want || label(x).indexOf(want) !== 0 || !x.getClientRects().length) return false;
    var card = scope && x.closest("article,li,tr,.option,.card");
    return !scope || (!!card && String(card.textContent).toLowerCase().indexOf(scope) >= 0);
  })[0];
  if (!el) return { pressed: false, error: "nothing to press: " + want + (scope ? " in " + scope : "") };
  // In a closed section ("Outside your preferences"): open it first, as a person would.
  for (var d = el.closest("details"); d; d = d.parentElement && d.parentElement.closest("details")) d.open = true;
  el.scrollIntoView({ block: "center" });
  if (p.show) return { pressed: false, shown: true, label: label(el) };
  var r = el.getBoundingClientRect(), dot = document.createElement("div");
  dot.style.cssText = "position:fixed;left:" + (r.left + r.width / 2 - 22) + "px;top:" + (r.top + r.height / 2 - 22) + "px;width:44px;height:44px;border-radius:50%;background:#4d6ef547;border:2px solid #4d6ef5d9;pointer-events:none;z-index:9999;transition:all .6s ease-out";
  document.body.appendChild(dot);
  requestAnimationFrame(function () { dot.style.transform = "scale(1.4)"; dot.style.opacity = "0"; });
  setTimeout(function () { dot.remove(); }, 700);
  el.click();
  return { pressed: true, label: label(el) };
}
function handle(m) {
  var p = m.params || {};
  switch (m.method) {
    case "w4/harness/press": post({ type: "w4/harness", id: m.id, result: pressFor(p) }); return;
    case "w4/harness/has": post({ type: "w4/harness", id: m.id, result: { found: String(document.body.innerText).toLowerCase().indexOf(String(p.text || "").toLowerCase()) >= 0 } }); return;
    case "ui/notifications/tool-input": w4.toolInput = p.arguments || {}; emit("input", w4.toolInput); return;
    case "ui/notifications/tool-result": applyResult(p, "remote"); return;
    case "ui/notifications/host-context-changed": applyContext(p); return;
    case "ui/notifications/tool-input-partial": case "ui/notifications/tool-cancelled": return;
    case "ui/resource-teardown": case "ping": respond(m.id, {}); return;
    default:
      if (m.id !== undefined) post({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found: " + m.method } });
  }
}
window.addEventListener("message", function (ev) {
  if (!parentWin || ev.source !== parentWin) return;
  var m = ev.data;
  if (!m || m.jsonrpc !== "2.0") return;
  if (m.method === undefined && m.id !== undefined) {
    var p = pending[m.id]; if (!p) return; delete pending[m.id];
    if (m.error) { var err = new Error(m.error.message || "Request failed"); err.code = m.error.code; err.data = m.error.data; p.reject(err); }
    else p.resolve(m.result);
    return;
  }
  if (typeof m.method === "string") handle(m);
});

w4.onState = function (cb) {
  listeners.state.push(cb);
  try { cb(w4.state, { version: w4.version, source: "initial" }); } catch (e) { console.error("[w4] render failed", e); }
  return function () { listeners.state = listeners.state.filter(function (x) { return x !== cb; }); };
};
w4.onToolInput = function (cb) { listeners.input.push(cb); };
w4.onContext = function (cb) { listeners.context.push(cb); };
w4.callTool = function (name, args) {
  return request("tools/call", { name: name, arguments: args || {} }, 60000).then(function (res) {
    applyResult(res, "remote");
    if (res && res.isError) {
      var text = (res.content || []).map(function (c) { return c.text || ""; }).join(" ");
      throw new Error(text || ("Tool " + name + " failed"));
    }
    return res;
  });
};
w4.setState = function (patch, description) {
  if (!isObj(patch)) return Promise.reject(new Error("w4.setState expects an object patch"));
  var entry = { patch: clone(patch) };
  pendingPatches.push(entry);
  recompute("local");
  var args = { patch: patch };
  if (description) args.description = String(description);
  var done = function () { pendingPatches = pendingPatches.filter(function (x) { return x !== entry; }); };
  return w4.callTool("w4_state_update", args).then(function () { done(); recompute("remote"); return w4.state; },
    function (e) { done(); recompute("rollback"); throw e; });
};
w4.ask = function (prompt, context) {
  var args = { prompt: String(prompt) };
  if (context !== undefined) args.context = context;
  return w4.callTool("w4_ask_agent", args);
};
// Send what this person filled in to the agent. The values are saved under
// state.submissions[me] first; the agent answers under state.results[me] or in chat.
w4.submit = function (values, opts) {
  opts = opts || {};
  var args = { values: isObj(values) ? values : {} };
  if (opts.form) args.form = String(opts.form);
  if (opts.summary) args.summary = String(opts.summary);
  return w4.callTool("w4_submit", args);
};
// This person's entry in a per-person map of the state (votes, submissions, results).
w4.mine = function (key) {
  var bag = w4.state[key], me = w4.me && w4.me.userId;
  if (!isObj(bag)) return undefined;
  return me && bag[me] !== undefined ? bag[me] : bag["$me"];
};
w4.say = function (text) { return request("ui/message", { role: "user", content: [{ type: "text", text: String(text) }] }); };
w4.openLink = function (url) { return request("ui/open-link", { url: String(url) }); };
// Another W4 conversation this person is in (room ids come from the state).
w4.openConversation = function (r, e) { return w4.openLink("https://matrix.to/#/" + encodeURIComponent(r) + (e ? "/" + encodeURIComponent(e) : "")); };

w4.esc = function (s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
};
w4.h = function (tag, props) {
  var el = document.createElement(tag);
  Object.keys(props || {}).forEach(function (k) {
    var v = props[k];
    if (v == null || v === false) return;
    if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class" || k === "className") el.className = v;
    else if (k === "style" && isObj(v)) Object.assign(el.style, v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  });
  (function add(kids) {
    kids.forEach(function (c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) add(c); else el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    });
  })(Array.prototype.slice.call(arguments, 2));
  return el;
};
w4.money = function (amount, currency) {
  var n = Number(amount) || 0;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD",
    maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
};
w4.person = function (userId) {
  var found = w4.participants.filter(function (p) { return p.userId === userId; })[0];
  if (found) return found;
  var local = String(userId || "").replace(/^@/, "").split(":")[0];
  return { userId: userId, displayName: local || "Someone", isAgent: /^agent-/.test(local) };
};
w4.nameOf = function (userId) { return w4.isMe(userId) ? "You" : w4.person(userId).displayName; };
w4.isMe = function (userId) { return !!(w4.me && w4.me.userId === userId); };
w4.initials = function (name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2).map(function (x) { return x.charAt(0).toUpperCase(); }).join("");
};
w4.people = function () { return w4.participants.filter(function (p) { return !p.isAgent; }); };

var lastW = 0, lastH = 0, queued = false;
function reportSize() {
  queued = false;
  var rect = document.documentElement.getBoundingClientRect();
  var w = Math.ceil(rect.width), h = Math.ceil(rect.height);
  if (w === lastW && h === lastH) return;
  lastW = w; lastH = h;
  notify("ui/notifications/size-changed", { width: w, height: h });
}
function scheduleSize() { if (!queued) { queued = true; requestAnimationFrame(reportSize); } }

var readyResolve;
w4.ready = new Promise(function (r) { readyResolve = r; });
window.w4 = w4;
function start() {
  if (typeof ResizeObserver === "function") new ResizeObserver(scheduleSize).observe(document.documentElement);
  if (!parentWin) { readyResolve(w4); return; }
  request("ui/initialize", {
    appInfo: { name: document.title || "web4-app", version: "1.0.0" },
    appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    protocolVersion: PROTOCOL
  }, 5000).then(function (res) {
    res = res || {};
    w4.connected = true;
    w4.hostCapabilities = res.hostCapabilities || {};
    w4.hostInfo = res.hostInfo || {};
    applyContext(res.hostContext || {});
    notify("ui/notifications/initialized", {});
    scheduleSize();
  }, function (e) { console.warn("[w4] host handshake failed, running standalone:", e.message); })
    .then(function () { readyResolve(w4); });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();`);
