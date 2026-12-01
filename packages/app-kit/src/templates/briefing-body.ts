// Markup + script of the "briefing" template. Renders entirely from w4.state.
import { compactHtml, compactJs, sharedJs } from "./shared.js";

const MARKUP = `
<main class="app">
  <div class="edition" id="masthead"><span id="edition"></span><span id="issue"></span></div>
  <header class="stack-sm">
    <p class="eyebrow" id="kicker" style="color:var(--ink)"></p>
    <h1 class="display" id="heading"></h1>
    <p class="lead" id="tagline"></p>
  </header>
  <section class="meter" id="meter" hidden></section>
  <div class="row" id="prefsRow" hidden><div class="chips" id="prefs" role="group" aria-label="Preferences"></div></div>
  <section class="card callout" id="callout" hidden></section>
  <figure class="hero" id="hero" hidden style="margin:0"></figure>
  <section class="stats" id="stats" hidden></section>
  <div class="stack-lg" id="sections"></div>
  <p class="tiny faint" id="footnote"></p>
  <p class="tiny faint" id="status" role="status"></p>
</main>`;

const SCRIPT = String.raw`
var S = w4.state;
function fail(e) { $("status").textContent = "Not sent: " + e.message; }
function ask(prompt) { $("status").textContent = ""; w4.ask(prompt).catch(fail); }
function text(id, value) { var el = $(id); el.textContent = value || ""; el.hidden = !value; }
function heroSvg(seed) {
  var W = 800, H = 340, cx = 330, R = 112, out = [], i;
  out.push('<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Abstract artwork"><defs><linearGradient id="hg" x1="0" x2="1">' +
    '<stop offset="0" stop-color="#f1d0bd"/><stop offset="1" stop-color="#b9a3de"/></linearGradient></defs><g stroke="#cbbde6" stroke-opacity=".09" fill="none">');
  for (i = 0; i < 9; i++) out.push('<path d="M0 ' + (205 + i * i * 2.6).toFixed(1) + "H" + W + '"/>');
  for (i = -6; i <= 14; i++) { var x = i * 60; out.push('<path d="M' + (400 + (x - 400) * 0.26).toFixed(1) + " 205L" + x + " " + H + '"/>'); }
  for (i = 0; i < 12; i++) out.push('<path d="M' + (i * 70 + 20) + ' 0V205" stroke-opacity=".05"/>');
  out.push('</g><g fill="none" stroke="url(#hg)" stroke-width="1.3">');
  var n = 7 + (seed % 3);
  for (i = 0; i < n; i++) {
    var t = (i / n) * 1.45, rx = Math.max(3, R * Math.cos(t)), x0 = cx + 210 * Math.sin(t);
    out.push('<ellipse cx="' + x0.toFixed(1) + '" cy="158" rx="' + rx.toFixed(1) + '" ry="' + R + '" stroke-opacity="' +
      (0.9 - i * 0.06).toFixed(2) + '"' + (i >= n - 2 ? ' stroke-dasharray="2 5"' : "") + "/>");
  }
  out.push("</g></svg>");
  return out.join("");
}
function renderMeter() {
  var b = S.budget, el = $("meter");
  el.hidden = !b;
  if (!b) return;
  var left = Math.max(0, b.limit - b.spent), pct = b.limit ? Math.min(100, (b.spent / b.limit) * 100) : 0;
  el.replaceChildren(
    h("div", null, h("div", { class: "meter-label" }, b.label), h("div", { class: "meter-value" }, w4.money(left, b.currency), h("small", null, "remaining"))),
    h("div", { class: "meter-bar", role: "progressbar", "aria-valuenow": Math.round(pct), "aria-valuemin": 0, "aria-valuemax": 100, "aria-label": "Budget used" },
      h("div", { class: "meter-fill", style: "width:" + pct + "%" })),
    h("span", { class: "meter-caption" }, w4.money(b.spent, b.currency) + " of " + w4.money(b.limit, b.currency)),
    b.cta ? h("button", { class: "link", onclick: function () { ask(b.cta.prompt); } }, b.cta.label, icon("out")) : null);
}
function renderPrefs() {
  var ps = S.preferences || [], on = S.prefsOn || {}, row = $("prefsRow");
  row.hidden = !ps.length;
  var changed = ps.some(function (p) { return !!on[p.id] !== !!p.on; });
  put("prefs", ps.map(function (p) {
    return h("button", { class: "chip" + (on[p.id] ? " is-on" : ""), "aria-pressed": String(!!on[p.id]), onclick: function () {
      var x = {}; x[p.id] = !on[p.id];
      w4.setState({ prefsOn: x }, (on[p.id] ? "Turned off " : "Turned on ") + p.label).catch(fail);
    } }, p.label);
  }));
  var old = $("update"); if (old) old.remove();
  if (changed) row.appendChild(h("button", { class: "link", id: "update", onclick: function () {
    ask("Update the briefing with these preferences: " + ps.filter(function (p) { return on[p.id]; }).map(function (p) { return p.label; }).join(", "));
  } }, "Update briefing", icon("arrow")));
}
function renderCallout() {
  var c = S.callout, el = $("callout");
  el.hidden = !c;
  if (!c) return;
  el.replaceChildren(h("div", { class: "stack-sm grow" }, h("div", { class: "strong small" }, c.title), c.body ? h("div", { class: "tiny muted" }, c.body) : null),
    c.action ? h("button", { class: "btn btn-primary", onclick: function () { ask(c.action.prompt); } }, c.action.label, icon("arrow")) : null);
}
function renderSections() {
  put("sections", (S.sections || []).map(function (s) {
    return h("article", { class: "stack" },
      s.kicker ? h("div", { class: "kicker" }, s.kicker) : null,
      h("h2", { class: "headline" }, s.title),
      s.body ? h("p", { class: "muted" }, s.body) : null,
      s.items.length ? h("div", { class: "list" }, s.items.map(function (it) {
        return h("div", { class: "list-row" }, h("div", { class: "grow" }, h("div", { class: "strong small" }, it.title),
          it.text ? h("div", { class: "small muted" }, it.text) : null), it.meta ? h("span", { class: "tiny faint" }, it.meta) : null);
      })) : null);
  }));
}
function render() {
  text("edition", S.edition); text("issue", S.issue); $("masthead").hidden = !S.edition && !S.issue;
  text("kicker", S.kicker); text("heading", S.heading); text("tagline", S.tagline); text("footnote", S.footnote);
  renderMeter(); renderPrefs(); renderCallout();
  var hero = $("hero");
  hero.hidden = !S.hero;
  if (S.hero && !hero.childNodes.length) {
    hero.innerHTML = heroSvg(S.hero.seed || 0);
    if (S.hero.caption) hero.appendChild(h("figcaption", { class: "hero-caption" }, S.hero.caption));
  }
  var st = $("stats");
  st.hidden = !(S.stats || []).length;
  put("stats", (S.stats || []).map(function (s) {
    return h("div", { class: "stat" }, h("div", { class: "stat-label" }, s.label), h("div", { class: "stat-value" }, s.value),
      s.delta ? h("div", { class: "stat-delta" + (s.trend === "up" ? " is-up" : s.trend === "down" ? " is-down" : "") }, s.delta) : null);
  }));
  renderSections();
}
w4.onState(function (s) { S = s; if (S.heading) render(); });
`;

export const BRIEFING_BODY = `${compactHtml(MARKUP)}\n<script>${sharedJs(["arrow", "out"], [])}\n${compactJs(SCRIPT)}</script>`;
