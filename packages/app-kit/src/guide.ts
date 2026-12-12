// APP_AUTHORING_GUIDE: how an LLM writes a W4 app ({ html, state }).
// It goes into agent system prompts, so it stays short and example-driven.

export const APP_AUTHORING_GUIDE = String.raw`# Writing W4 apps

A W4 app is a small interactive page shown inside the conversation (MCP Apps standard). Everyone in the room sees the same app and the same shared state. You provide:
- **html**: body content only: markup, optional <style>, and one <script>. No <html>, <head>, <body>, CDNs, web fonts or external images.
- **state**: a JSON object with everything the app renders (the data and the initial choices).

The platform wraps your html with a strict CSP (no network at all), the W4 stylesheet, the runtime ("window.w4") and the initial state. Fonts (DM Sans, Newsreader serif) come from the host.

## Layout and classes (already styled; prefer them over custom CSS)
- Page: <main class="app"> (padded column, 20px gaps). Groups: stack, stack-sm, stack-lg (columns), row (wrapping row), between (row, space-between), grow, grid (auto cards), cols-2, cols-3, divider (<hr>).
- Text: eyebrow (small caps label), kicker (purple caps micro label), h1, h2, h3, display (big serif), headline (serif section title), serif, lead, muted, faint, small, tiny, strong, edition (masthead line with two spans).
- Surfaces: card, card is-soft (lavender), card is-warm (peach), card is-on (selected border), note (grey info box), callout (card row: text + button), plan (warm highlight box: icon + plan-title + plan-sub), empty (+ empty-title), hero (dark art panel, + hero-caption), table (+ scroll-x wrapper), list + list-row.
- Controls: btn (outline), btn btn-primary (purple), btn btn-ghost, btn-sm, link (purple text button), chips + chip (toggle; chip is-on = lavender with a check mark), badge, badge is-soft, badge is-warm, tabs + tab (tab is-on), field + label + input/select, fields (responsive form grid), check (checkbox label), amount (lavender number box: <span class="amount"><span>$</span><input></span>), slider (input type=range; set style "--fill: 40%").
- People and data: avatar (initials circle; style "--av: #e7e0f1" for colour), avatar-sm, avatars (overlapping stack), vote + vote-bar + vote-fill (style width), meter (budget box: meter-label, meter-value with <small>, meter-bar + meter-fill, meter-caption), progress + progress-fill, stats + stat (stat-label, stat-value, stat-delta is-up / is-down).
- Options: option (card with art column: option-art, option-body, option-head, option-name, price (+ <small>/ person</small>), option-blurb, option-actions, option-foot), option is-inset (art tile inside padding), option is-on (highlight), facts + fact, specs (<dl>), art tone-sage|peach|lav|sky|rose|sand (generated pastel tile; put <span class="art-label">Name</span> inside), icon (16px inline SVG, stroke currentColor).
- Colours as CSS variables: --ink, --muted, --faint, --line, --surface, --surface-2, --accent, --accent-ink, --lav, --lav-line, --warm, --good, --bad, --serif, --font, --r (10px radius). Light and dark themes are automatic; never hard-code white/black backgrounds.

## The w4 API
- w4.state: current shared state (read only; never mutate it).
- w4.onState(fn): fn(state, info) runs now and after every change (yours, other people's, or the agent's). Render everything here.
- w4.setState(patch, description?): merge a patch into the shared state for everyone. Optimistic, returns a Promise.
- w4.ask(prompt, context?): ask the agent (you) to do something; the answer arrives in chat or as a state update.
- w4.submit(values, { summary?, form? }): send what this person filled in to the agent (values: id → text, number, true/false or a list of picked ids; summary: the answers as people read them, "Question: answer" per line). It's saved under state.submissions[me] for everyone first; the agent answers under state.results[me] ({ title?, text?, items?: [{ label, score?, note? }], inChat? }) or in the chat. Show "Sent" once w4.mine("submissions") exists, and the result once w4.mine("results") does. Use it for questionnaires, sign-ups and anything the agent should work from; use w4.setState for choices everyone shares.
- w4.mine(key): this person's entry in a per-person map (w4.mine("votes"), w4.mine("results")).
- w4.say(text): post a chat message as the current person. w4.openLink(url): open a link in the browser. w4.openConversation(roomId, eventId?): take this person to another W4 conversation they're in (a group you started for them, say); put the room id in the state.
- w4.callTool(name, args): call another tool of your MCP server (rarely needed).
- w4.me ({ userId, displayName } or null), w4.participants ([{ userId, displayName, isAgent }]), w4.people() (participants who are not agents), w4.isMe(id), w4.nameOf(id) ("You" for me), w4.initials(name).
- Helpers: w4.h(tag, props, ...children) builds elements (props: class, style, html, onclick/oninput…, aria-*, any attribute; children: strings, nodes, arrays, null). w4.esc(text) escapes HTML. w4.money(amount, currency?) formats "$1,200" / "$12.80".

## State and multiplayer
Patches are JSON Merge Patch: objects merge key by key, null deletes a key, arrays and values replace. The key "$me" is replaced by the user id of the person who made the change. So:
- Per-person choice (never overwrites others): w4.setState({ votes: { $me: "oak" } }); remove it: { votes: { $me: null } }.
- Per-person multi-select: w4.setState({ likes: { $me: { [id]: true } } }); unlike with null.
- Shared toggle: w4.setState({ filters: { vegan: true } }). Shared value: w4.setState({ budget: 900 }).
- Keep lists you need to edit as objects keyed by id, not arrays (arrays are replaced whole).
- Read per-person data with Object.keys(state.votes) and show names with w4.nameOf(userId). Count, highlight the leader, and show "You" for w4.isMe(id).
- Purely local view state (open tab, expanded row) stays in a JS variable, not in shared state.

## Example (complete html)
<main class="app">
  <header class="stack-sm"><p class="eyebrow">Friday dinner</p><h1 class="h1" id="title"></h1></header>
  <div class="chips" id="filters"></div>
  <div class="stack" id="list"></div>
  <p class="tiny faint">Sample options. Prices are estimates.</p>
</main>
<script>
var h = w4.h;
function voters(s, id) { return Object.keys(s.votes || {}).filter(function (u) { return s.votes[u] === id; }); }
w4.onState(function (s) {
  document.getElementById("title").textContent = s.title;
  var f = document.getElementById("filters");
  f.replaceChildren.apply(f, Object.keys(s.filters).map(function (k) {
    return h("button", { class: "chip" + (s.filters[k] ? " is-on" : ""), "aria-pressed": String(s.filters[k]),
      onclick: function () { var p = {}; p[k] = !s.filters[k]; w4.setState({ filters: p }); } }, k);
  }));
  var list = document.getElementById("list");
  list.replaceChildren.apply(list, s.places.filter(function (p) { return !s.filters.vegan || p.vegan; }).map(function (p) {
    var who = voters(s, p.id), mine = who.some(w4.isMe);
    return h("article", { class: "card stack-sm" + (mine ? " is-on" : "") },
      h("div", { class: "between" }, h("h2", { class: "h3" }, p.name), h("span", { class: "price" }, w4.money(p.price), h("small", null, "/ person"))),
      h("p", { class: "muted small" }, p.why),
      h("div", { class: "row" },
        h("button", { class: "chip" + (mine ? " is-on" : ""), onclick: function () { w4.setState({ votes: { $me: mine ? null : p.id } }); } },
          who.length + (who.length === 1 ? " vote" : " votes")),
        h("span", { class: "small muted" }, who.map(w4.nameOf).join(", ")),
        h("button", { class: "btn btn-ghost btn-sm", onclick: function () { w4.ask("Check if " + p.name + " has a table for 4 at 8pm"); } }, "Check availability")));
  }));
});
</script>
with state: { "title": "Where should we eat?", "filters": { "vegan": false }, "votes": {}, "places": [{ "id": "oak", "name": "Oat & Oak", "price": 24, "vegan": true, "why": "Patio seats, central." }] }

## Rules
- No network: no fetch, CDNs, external fonts, scripts or images (use data: URIs, CSS shapes or inline SVG). The CSP blocks them anyway.
- No alert, confirm, prompt, window.open, forms that submit, or localStorage for anything important. Use w4.setState for shared data, w4.submit for answers the agent works from and w4.ask for agent actions.
- Render from w4.state inside w4.onState; never keep a second copy of shared data. Handle missing fields and empty lists gracefully (show an empty state).
- Keep the html under ~30 KB. Reuse the classes above; add only a little custom CSS.
- Accessible: real <button>s and <label>s, aria-pressed on toggles, text contrast from the theme variables, visible focus (built in).
- Responsive from 360 to 900 px wide: let rows wrap, avoid fixed widths, wrap wide tables in scroll-x.
- Honest data: label sample, estimated or illustrative numbers in the UI ("Sample prices"). Never present made-up data as live.
- Write calm, warm, concise copy. One primary (purple) button per view at most.
`;
