// Markup + script of the "poll" template. Renders entirely from w4.state.
import { compactHtml, compactJs, sharedJs } from "./shared.js";

const MARKUP = `
<main class="app">
  <header class="stack-sm">
    <p class="eyebrow" id="eyebrow"></p>
    <h1 class="h1" id="heading"></h1>
    <p class="lead small" id="subtitle"></p>
  </header>
  <section class="plan" id="plan" hidden></section>
  <section class="fields" id="fields" hidden></section>
  <p class="note" id="constraints" hidden></p>
  <section class="stack">
    <div class="between"><h2 class="h3" id="listTitle"></h2><span class="row tiny muted" id="turnout"></span></div>
    <div class="stack" id="options"></div>
  </section>
  <p class="tiny faint" id="footer"></p>
  <p class="tiny faint" id="status" role="status"></p>
</main>`;

const SCRIPT = String.raw`
var S = w4.state, built = {};
function myId() { return w4.me ? w4.me.userId : "$me"; }
function fail(e) { $("status").textContent = "Not saved: " + e.message; }
function save(patch, what) { $("status").textContent = ""; w4.setState(patch, what).catch(fail); }
function picked(v, id) { return S.multiple ? !!(v && v[id]) : v === id; }
function voters(id) {
  var V = S.votes || {};
  return Object.keys(V).filter(function (u) { return picked(V[u], id); }).map(function (u) { return u === "$me" ? myId() : u; })
    .filter(function (u, i, a) { return a.indexOf(u) === i; });
}
function mine(id) { var V = S.votes || {}; return picked(V[myId()], id) || picked(V["$me"], id); }
function vote(o) {
  var on = mine(o.id), p;
  if (S.multiple) { p = {}; p[o.id] = on ? null : true; } else p = on ? null : o.id;
  save({ votes: { $me: p } }, (on ? "Removed vote for " : "Voted for ") + o.name);
}
function text(id, value) { var el = $(id); el.textContent = value || ""; el.hidden = !value; }
function renderPlan() {
  var p = S.plan, el = $("plan");
  el.hidden = !p;
  if (!p) return;
  el.replaceChildren(icon(p.icon || "calendar"),
    h("div", { class: "grow" }, h("div", { class: "plan-title" }, p.title), p.detail ? h("div", { class: "plan-sub" }, p.detail) : null),
    p.badge ? h("span", { class: "badge" }, p.badge) : null);
}
function field(f) {
  var id = "f-" + f.id, vals = S.fieldValues || {};
  if (f.type === "checkbox") {
    var cb = h("input", { type: "checkbox", id: id, onchange: function (e) { var p = {}; p[f.id] = e.target.checked; save({ fieldValues: p }, f.label + (e.target.checked ? " on" : " off")); } });
    built[f.id] = function (v) { cb.checked = !!v; };
    return h("label", { class: "check", for: id }, cb, f.label);
  }
  var input = h("input", { class: "input", id: id, type: f.type, onchange: function (e) {
    var p = {}; p[f.id] = f.type === "number" ? Number(e.target.value) : e.target.value; save({ fieldValues: p }, f.label + " changed");
  } });
  built[f.id] = function (v) { if (document.activeElement !== input) input.value = v == null ? "" : v; };
  return h("div", { class: "field" }, h("label", { class: "label", for: id }, f.label), input);
}
function renderFields() {
  var fs = S.fields || [], el = $("fields");
  el.hidden = !fs.length;
  if (!el.childNodes.length && fs.length) put("fields", fs.map(field));
  fs.forEach(function (f) { if (built[f.id]) built[f.id]((S.fieldValues || {})[f.id]); });
}
function renderOption(o, i, top) {
  var who = voters(o.id), on = mine(o.id), lead = top > 0 && who.length === top;
  var price = o.price != null ? h("span", { class: "price" }, w4.money(o.price, S.currency), h("small", null, o.priceUnit)) : null;
  return h("article", { class: "option is-inset" + (lead ? " is-on" : "") + (o.image ? " has-photo" : "") },
    h("div", { class: "option-art" }, art(o, i)),
    h("div", { class: "option-body" },
      lead ? h("div", { class: "kicker" }, "Most votes") : null,
      h("div", { class: "option-head" }, h("h3", { class: "option-name" }, o.name), price),
      o.blurb ? h("p", { class: "option-blurb" }, o.blurb) : null,
      o.facts.length ? h("div", { class: "facts" }, o.facts.map(function (f) { return h("span", { class: "fact" }, icon(f.icon), f.text); })) : null,
      h("div", { class: "option-foot" },
        h("div", { class: "row" },
          h("button", { class: "chip" + (on ? " is-on" : ""), "aria-pressed": String(on), title: on ? "Remove your vote" : "Vote for " + o.name,
            onclick: function () { vote(o); } }, plural(who.length, "vote", "votes")),
          who.length ? avatars(who) : null,
          h("span", { class: "small muted" }, who.length ? names(who) : on ? "" : "Tap to vote")),
        o.action ? h("button", { class: "btn", onclick: function () { w4.ask(o.action.prompt).catch(fail); } }, o.action.label) : null)));
}
function render() {
  text("eyebrow", S.eyebrow); text("heading", S.heading); text("subtitle", S.subtitle); text("listTitle", S.listTitle);
  text("footer", S.footer);
  text("constraints", (S.constraints || []).map(function (c) { return c.who + ": " + c.text; }).join(" · "));
  renderPlan(); renderFields();
  var counts = S.options.map(function (o) { return voters(o.id).length; });
  var top = Math.max.apply(null, counts.concat([0]));
  var all = [];
  S.options.forEach(function (o) { voters(o.id).forEach(function (u) { if (all.indexOf(u) < 0) all.push(u); }); });
  var people = w4.people().length;
  $("turnout").replaceChildren(all.length ? avatars(all) : "", people ? all.length + " of " + people + " voted" : plural(all.length, "person voted", "people voted"));
  put("options", S.options.map(function (o, i) { return renderOption(o, i, top); }));
}
w4.onState(function (s) { S = s; if (S.options) render(); });
`;

export const POLL_BODY = `${compactHtml(MARKUP)}\n<script>${sharedJs(["calendar", "clock", "pin", "car", "walk", "bike", "parking", "leaf", "star", "access", "info"])}\n${compactJs(SCRIPT)}</script>`;
