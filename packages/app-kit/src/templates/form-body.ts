// Markup + script of the "form" template. Renders from w4.state; what someone is
// filling in stays local (a draft) until they send it with w4.submit.
import { compactHtml, compactJs, sharedJs } from "./shared.js";

const MARKUP = `
<style>
.q { gap: 10px; }
.q-head { gap: 2px; }
.opts { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
.opt { align-items: flex-start; padding: 9px 12px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.opt:has(input:checked) { border-color: var(--lav-line); background: var(--lav); color: var(--accent-ink); }
.opt input { margin-top: 2px; flex: none; }
.opt-text { display: flex; flex-direction: column; gap: 1px; }
.scale { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.scale .opt { min-width: 40px; justify-content: center; padding: 8px 10px; }
.scale .opt input { position: absolute; opacity: 0; pointer-events: none; }
.scale .opt:has(input:focus-visible) { box-shadow: 0 0 0 3px var(--ring); }
.scale-wrap { align-self: flex-start; display: flex; flex-direction: column; gap: 6px; }
.ends { display: flex; justify-content: space-between; gap: 16px; }
textarea.input { height: auto; min-height: 84px; padding: 10px 12px; resize: vertical; font: inherit; }
.err { color: var(--bad); }
.q.is-bad { border-color: var(--bad); }
.item { display: grid; gap: 4px 12px; grid-template-columns: minmax(90px, 160px) 1fr auto; align-items: center; }
.item .progress { min-width: 80px; background: var(--surface); }
.item-note { grid-column: 1 / -1; }
.paras p + p { margin-top: 8px; }
</style>
<main class="app">
  <header class="stack-sm">
    <p class="eyebrow" id="eyebrow"></p>
    <h1 class="h1" id="heading"></h1>
    <p class="lead small" id="intro"></p>
  </header>
  <section class="stack" id="form"></section>
  <p class="small" id="status" role="status" hidden></p>
  <section class="stack" id="sent" hidden></section>
  <div class="between"><p class="tiny faint" id="footer"></p><span class="row tiny muted" id="turnout"></span></div>
</main>`;

const SCRIPT = String.raw`
var S = w4.state, draft = null, editing = false, sending = false, built = false;
function text(id, value) { var el = $(id); el.textContent = value || ""; el.hidden = !value; }
function qs() { return S.questions || []; }
function sub() { return w4.mine("submissions"); }
function res() { return w4.mine("results"); }
function status(t, bad) { var el = $("status"); el.textContent = t || ""; el.hidden = !t; el.classList.toggle("err", !!bad); }
function startDraft() {
  var s = sub(), old = s && s.values ? s.values : {};
  draft = {};
  qs().forEach(function (q) {
    var v = old[q.id] !== undefined ? old[q.id] : q.value;
    if (q.kind === "checkboxes") draft[q.id] = Array.isArray(v) ? v.slice() : [];
    else draft[q.id] = v === undefined ? null : v;
  });
}
function err(q, t) {
  var el = $("err-" + q.id), box = $("q-" + q.id);
  if (el) { el.textContent = t || ""; el.hidden = !t; }
  if (box) box.classList.toggle("is-bad", !!t);
}
function pick(q, id, on, input) {
  if (q.kind !== "checkboxes") { draft[q.id] = q.kind === "scale" ? Number(id) : id; err(q, ""); return; }
  var list = draft[q.id].filter(function (x) { return x !== id; });
  if (on) {
    if (q.max && list.length >= q.max) { input.checked = false; err(q, "Pick up to " + q.max + "."); return; }
    list.push(id);
  }
  draft[q.id] = list; err(q, "");
}
function option(q, o, type) {
  var v = draft[q.id], on = type === "checkbox" ? v.indexOf(o.id) >= 0 : String(v) === String(o.id);
  var input = h("input", { type: type, name: "q-" + q.id, value: o.id, checked: on });
  input.addEventListener("change", function () { pick(q, o.id, input.checked, input); });
  return h("label", { class: "check opt" }, input,
    h("span", { class: "opt-text" }, o.label, o.hint ? h("span", { class: "tiny muted" }, o.hint) : null));
}
function scaleOf(q) { var s = q.scale || {}; return { min: s.min == null ? 1 : s.min, max: s.max || 5, low: s.low || "", high: s.high || "" }; }
function control(q) {
  if (q.kind === "checkboxes" || q.kind === "choice") {
    var type = q.kind === "checkboxes" ? "checkbox" : "radio";
    return h("div", { class: "opts", role: type === "radio" ? "radiogroup" : "group", "aria-label": q.label }, q.options.map(function (o) { return option(q, o, type); }));
  }
  if (q.kind === "scale") {
    var sc = scaleOf(q), steps = [];
    for (var n = sc.min; n <= sc.max; n++) steps.push(option(q, { id: String(n), label: String(n) }, "radio"));
    return h("div", { class: "scale-wrap" }, h("div", { class: "scale", role: "radiogroup", "aria-label": q.label }, steps),
      sc.low || sc.high ? h("div", { class: "ends tiny muted" }, h("span", null, sc.low), h("span", null, sc.high)) : null);
  }
  var props = { class: "input", id: "in-" + q.id, placeholder: q.placeholder || "", "aria-label": q.label };
  var box = h(q.multiline ? "textarea" : "input", props);
  box.value = draft[q.id] == null ? "" : String(draft[q.id]);
  box.addEventListener("input", function () { draft[q.id] = box.value; err(q, ""); });
  return box;
}
function question(q, i) {
  return h("section", { class: "card stack q", id: "q-" + q.id },
    h("div", { class: "stack-sm q-head" },
      h("h2", { class: "h3" }, (i + 1) + ". " + q.label, q.required ? null : h("span", { class: "tiny faint" }, "  optional")),
      q.help ? h("p", { class: "small muted" }, q.help) : null),
    control(q),
    h("p", { class: "small err", id: "err-" + q.id, hidden: true }));
}
function missing(q) {
  var v = draft[q.id];
  if (q.kind === "checkboxes") { var least = q.min != null ? q.min : (q.required ? 1 : 0); return v.length < least ? (least === 1 ? "Pick at least one." : "Pick at least " + least + ".") : ""; }
  if (!q.required) return "";
  if (q.kind === "text") return String(v || "").trim() ? "" : "Please answer this one.";
  return v == null ? "Pick one." : "";
}
function labelOf(q, id) { var o = q.options.filter(function (x) { return x.id === id; })[0]; return o ? o.label : String(id); }
function answerText(q, v) {
  if (q.kind === "checkboxes") return v.length ? v.map(function (id) { return labelOf(q, id); }).join(", ") : "(none)";
  if (v == null || v === "") return "(no answer)";
  if (q.kind === "choice") return labelOf(q, v);
  if (q.kind === "scale") { var sc = scaleOf(q); return v + " of " + sc.max + (sc.low && sc.high ? " (" + sc.low + " to " + sc.high + ")" : ""); }
  return String(v).trim();
}
function send() {
  if (sending) return;
  var first = null, miss = [];
  qs().forEach(function (q, i) { var m = missing(q); err(q, m); if (m) { miss.push(i + 1); first = first || q; } });
  if (first) { $("q-" + first.id).scrollIntoView({ block: "center", behavior: "smooth" }); status("Answer " + (miss.length > 1 ? "questions " : "question ") + miss.join(", ") + " first.", true); return; }
  var values = {}, lines = [];
  qs().forEach(function (q) {
    var v = draft[q.id];
    values[q.id] = q.kind === "text" ? String(v || "").trim() : v;
    lines.push(q.label + ": " + answerText(q, v));
  });
  sending = true; status("Sending…"); renderForm();
  setTimeout(function () { if (sending) status("Still waiting for an answer…"); }, 15000);
  w4.submit(values, { summary: lines.join("\n") }).then(function () {
    sending = false; editing = false; built = false; status(""); render();
  }, function (e) { sending = false; renderForm(); status("Not sent: " + e.message, true); });
}
function renderForm() {
  if (!built) {
    if (!draft) startDraft();
    put("form", qs().map(question).concat([h("div", { class: "row" },
      h("button", { class: "btn btn-primary", id: "send", onclick: send }, S.submitLabel || "Send"),
      editing ? h("button", { class: "btn btn-ghost", onclick: function () { editing = false; built = false; render(); } }, "Cancel") : null)]));
    built = true;
  }
  var b = $("send");
  if (b) { b.disabled = sending; b.textContent = sending ? "Sending…" : (S.submitLabel || "Send"); }
}
function paras(t) { return h("div", { class: "paras" }, String(t).split("\n\n").map(function (p) { return h("p", null, p.trim()); })); }
function item(it) {
  var score = typeof it.score === "number" ? Math.max(0, Math.min(100, it.score)) : null;
  return h("div", { class: "item" },
    h("span", { class: "small strong" }, it.label),
    score == null ? h("span") : h("div", { class: "progress", role: "img", "aria-label": it.label + " " + Math.round(score) + " of 100" }, h("div", { class: "progress-fill", style: { width: score + "%" } })),
    score == null ? h("span") : h("span", { class: "small muted" }, String(Math.round(score))),
    it.note ? h("p", { class: "small muted item-note" }, it.note) : null);
}
function result(r) {
  return h("section", { class: "card is-soft stack" },
    h("p", { class: "kicker" }, S.resultLabel || "Your result"),
    r.title ? h("h2", { class: "h2" }, r.title) : null,
    r.text ? paras(r.text) : null,
    r.items && r.items.length ? h("div", { class: "stack-sm" }, r.items.map(item)) : null);
}
function renderSent(s, r) {
  var at = new Date(s.at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  var kids = [h("div", { class: "between" }, h("span", { class: "small muted" }, "You sent your answers at " + at),
    h("button", { class: "btn btn-ghost btn-sm", onclick: function () { editing = true; draft = null; built = false; render(); } }, "Change answers"))];
  if (r && !r.inChat) kids.push(result(r));
  else kids.push(h("p", { class: "note", role: "status" }, r && r.inChat ? "The answer is in the chat." : (S.waiting || "Sent.")));
  if (s.summary) kids.push(h("details", { class: "small muted" }, h("summary", null, "Your answers"), h("div", { class: "paras" }, s.summary.split("\n").map(function (l) { return h("p", null, l); }))));
  put("sent", kids);
}
function turnout() {
  var ids = Object.keys(S.submissions || {}), people = w4.people().length;
  $("turnout").replaceChildren(people > 1 && ids.length ? avatars(ids) : "", people > 1 ? ids.length + " of " + people + " sent" : "");
}
function render() {
  text("eyebrow", S.eyebrow); text("heading", S.heading); text("intro", S.intro); text("footer", S.footer);
  var s = sub(), open = editing || !s;
  $("form").hidden = !open; $("sent").hidden = open;
  if (open) renderForm();
  else { built = false; draft = null; renderSent(s, res()); }
  turnout();
}
w4.onState(function (s) { S = s; if (S.questions) render(); });
`;

export const FORM_BODY = `${compactHtml(MARKUP)}\n<script>${sharedJs([], ["people"])}\n${compactJs(SCRIPT)}</script>`;
