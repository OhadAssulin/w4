// Markup + script of the "shortlist" template. Renders entirely from w4.state.
import { compactHtml, compactJs, sharedJs } from "./shared.js";

const MARKUP = `
<main class="app">
  <h1 class="h2" id="heading" hidden></h1>
  <section class="card stack" id="prefs" hidden>
    <div class="between" id="b1">
      <label class="strong" for="amount" id="blabel" style="font-weight:500"></label>
      <span class="amount"><span id="cur"></span><input id="amount" inputmode="numeric" aria-label="Budget amount"></span>
    </div>
    <div class="stack-sm" id="b2">
      <input type="range" class="slider" id="slider" aria-labelledby="blabel">
      <div class="between tiny muted"><span id="bmin"></span><span id="bnote"></span><span id="bmax"></span></div>
    </div>
    <hr class="divider" id="fdiv">
    <div class="chips" id="chips" role="group" aria-label="Preferences"></div>
  </section>
  <nav class="tabs" role="tablist" id="tabs"></nav>
  <section id="panel" class="stack"></section>
  <p class="tiny faint" id="status" role="status"></p>
</main>`;

const SCRIPT = String.raw`
var S = w4.state, tab = "picks", openSpecs = {}, moreOpen = false;
function myId() { return w4.me ? w4.me.userId : "$me"; }
function bval() { return S.budgetValue != null ? S.budgetValue : (S.budget ? S.budget.value : Infinity); }
function money(n) { return w4.money(n, S.currency); }
function fits(o) {
  if (S.budget && o.price > bval()) return false;
  var on = S.filtersOn || {};
  return (S.filters || []).every(function (f) { return !on[f.id] || (o.tags || []).indexOf(f.id) >= 0; });
}
function likers(id) {
  var L = S.likes || {};
  return Object.keys(L).filter(function (u) { return L[u] && L[u][id]; }).map(function (u) { return u === "$me" ? myId() : u; });
}
function iLike(id) { var L = S.likes || {}; return !!((L[myId()] || {})[id] || (L["$me"] || {})[id]); }
function compared() { var c = S.compare || {}; return S.options.filter(function (o) { return c[o.id]; }); }
function fail(e) { $("status").textContent = "Not saved: " + e.message; }
function save(patch, what) { $("status").textContent = ""; w4.setState(patch, what).catch(fail); }

function renderBudget() {
  var b = S.budget, nf = (S.filters || []).length;
  $("prefs").hidden = !b && !nf; $("b1").hidden = $("b2").hidden = !b; $("fdiv").hidden = !b || !nf; $("chips").hidden = !nf;
  if (!b) return;
  var v = bval(), sl = $("slider"), am = $("amount");
  $("blabel").textContent = b.label; $("cur").textContent = money(0).replace(/[\d.,\s]/g, "") || S.currency;
  sl.min = b.min; sl.max = b.max; sl.step = b.step;
  if (document.activeElement !== sl) sl.value = v;
  if (document.activeElement !== am) am.value = v;
  fill(v);
  $("bmin").textContent = money(b.min); $("bmax").textContent = money(b.max); $("bnote").textContent = b.note || "";
}
function fill(v) { var b = S.budget; $("slider").style.setProperty("--fill", ((v - b.min) / ((b.max - b.min) || 1)) * 100 + "%"); }
function renderChips() {
  var on = S.filtersOn || {};
  put("chips", (S.filters || []).map(function (f) {
    return h("button", { class: "chip" + (on[f.id] ? " is-on" : ""), "aria-pressed": String(!!on[f.id]),
      onclick: function () { var p = {}; p[f.id] = !on[f.id]; save({ filtersOn: p }, (on[f.id] ? "Removed " : "Added ") + f.label); } }, f.label);
  }));
}
function renderTabs() {
  var n = compared().length, tabs = [["picks", "Your picks"], ["compare", "Compare (" + n + ")"], ["details", "Details"]];
  put("tabs", tabs.map(function (t) {
    return h("button", { class: "tab" + (tab === t[0] ? " is-on" : ""), role: "tab", "aria-selected": String(tab === t[0]),
      onclick: function () { tab = t[0]; render(); } }, t[1]);
  }));
}
function card(o, i) {
  var liked = iLike(o.id), who = likers(o.id), cmp = !!(S.compare || {})[o.id];
  var ask = S.askName ? "Ask " + S.askName : "Ask " + S.agentName;
  return h("article", { class: "option" + (o.featured ? " is-on" : "") + (o.image ? " has-photo" : "") },
    h("div", { class: "option-art" }, art(o, i)),
    h("div", { class: "option-body" },
      o.tag ? h("div", { class: "kicker" }, o.tag) : null,
      h("div", { class: "option-head" }, h("h3", { class: "option-name" }, o.name), h("span", { class: "price" }, money(o.price))),
      o.blurb ? h("p", { class: "option-blurb" }, o.blurb) : null,
      h("div", { class: "option-actions" },
        h("button", { class: "btn btn-sm" + (liked ? " is-on" : ""), "aria-pressed": String(liked), onclick: function () {
          save({ likes: { $me: flag(o.id, liked) } }, (liked ? "Unliked " : "Liked ") + o.name);
        } }, icon("heart"), liked ? "Liked" : "Like"),
        who.length ? avatars(who) : null,
        h("button", { class: "btn btn-ghost btn-sm", onclick: function () {
          var q = S.askName ? S.askName + ", what do you think of the " + o.name + " (" + money(o.price) + ")?" : "Tell me more about the " + o.name;
          (S.askName ? w4.say(q) : w4.ask(q)).catch(fail);
        } }, ask)),
      openSpecs[o.id] && o.specs.length ? h("dl", { class: "specs" }, o.specs.map(function (s) { return [h("dt", null, s.label), h("dd", null, s.value)]; })) : null,
      h("div", { class: "option-foot" },
        h("button", { class: "chip" + (cmp ? " is-on" : ""), "aria-pressed": String(cmp), onclick: function () {
          save({ compare: flag(o.id, cmp) }, (cmp ? "Stopped comparing " : "Comparing ") + o.name);
        } }, "Compare"),
        o.specs.length ? h("button", { class: "link", "aria-expanded": String(!!openSpecs[o.id]), onclick: function () {
          openSpecs[o.id] = !openSpecs[o.id]; render();
        } }, openSpecs[o.id] ? "Hide details" : "Details", icon("arrow")) : null)));
}
function picks() {
  var ok = [], out = [];
  S.options.forEach(function (o, i) { (fits(o) ? ok : out).push([o, i]); });
  var list = [h("div", { class: "between" },
    h("h2", { class: "h3" }, ok.length ? plural(ok.length, S.itemNoun.replace(/s$/, ""), S.itemNoun) + " fit your preferences" : "Nothing fits yet"),
    h("span", { class: "tiny muted" }, S.sourceLabel))];
  if (!ok.length) list.push(empty("No matches", "Try a higher budget or fewer filters."));
  ok.forEach(function (x) { list.push(card(x[0], x[1])); });
  // Open stays open across renders (a like in there re-renders the list).
  if (out.length) list.push(h("details", { class: "more", open: moreOpen, ontoggle: function (e) { moreOpen = e.target.open; } }, h("summary", null, "Outside your preferences (" + out.length + ")"),
    h("div", { class: "stack" }, out.map(function (x) { return card(x[0], x[1]); }))));
  return list;
}
function compareView() {
  var c = compared();
  if (c.length < 2) return [empty("Pick two or more", "Tap Compare on the options you are weighing up.")];
  var labels = [];
  c.forEach(function (o) { o.specs.forEach(function (s) { if (labels.indexOf(s.label) < 0) labels.push(s.label); }); });
  var row = function (label, cells) { return h("tr", null, h("th", { scope: "row" }, label), cells.map(function (x) { return h("td", null, x); })); };
  return [h("div", { class: "scroll-x" }, h("table", { class: "table" },
    h("thead", null, h("tr", null, h("th", null, ""), c.map(function (o) { return h("th", { scope: "col" }, o.name); }))),
    h("tbody", null, row("Price", c.map(function (o) { return money(o.price); })),
      labels.map(function (l) { return row(l, c.map(function (o) { var s = o.specs.filter(function (x) { return x.label === l; })[0]; return s ? s.value : "—"; })); }))))];
}
function details() {
  return [h("div", { class: "note stack-sm" }, (S.notes || []).concat([S.sourceLabel]).map(function (n) { return h("p", null, n); }))];
}
function render() {
  $("heading").hidden = !S.heading; $("heading").textContent = S.heading || "";
  renderBudget(); renderChips(); renderTabs();
  put("panel", tab === "compare" ? compareView() : tab === "details" ? details() : picks());
}
$("slider").addEventListener("input", function (e) { $("amount").value = e.target.value; fill(Number(e.target.value)); });
$("slider").addEventListener("change", function (e) { save({ budgetValue: Number(e.target.value) }, "Budget set to " + money(Number(e.target.value))); });
$("amount").addEventListener("change", function (e) {
  var b = S.budget, v = Math.max(b.min, Math.min(b.max, Number(String(e.target.value).replace(/[^\d.]/g, "")) || 0));
  save({ budgetValue: v }, "Budget set to " + money(v));
});
w4.onState(function (s) { S = s; if (S.options) render(); });
`;

export const SHORTLIST_BODY = `${compactHtml(MARKUP)}\n<script>${sharedJs(["heart", "arrow"])}\n${compactJs(SCRIPT)}</script>`;
