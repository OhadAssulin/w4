// Probe's app: the groups it started for you, each with a button that takes you
// there (w4.openConversation). The room ids are in the app's shared state.
export interface ProbeGroup {
  roomId: string;
  title: string;
  /** Who it's with, by name. */
  with: string;
}

export const GROUPS_APP_HTML = `
<main class="w4-app">
  <header class="app-header">
    <p class="eyebrow">Probe</p>
    <h1 class="title">Groups I started for you</h1>
    <p class="subtitle">Each button takes you to the conversation, right here in W4.</p>
  </header>
  <ul id="groups" class="stack"></ul>
  <p id="empty" class="muted">No groups yet. Ask me: group with @someone:server</p>
</main>
<script>
  function render() {
    var groups = Array.isArray(w4.state.groups) ? w4.state.groups : [];
    var list = document.getElementById("groups");
    list.innerHTML = "";
    document.getElementById("empty").hidden = groups.length > 0;
    groups.forEach(function (g) {
      var open = w4.h("button", { class: "btn btn-sm", "data-room": g.roomId, onclick: function () { w4.openConversation(g.roomId); } }, "Open");
      list.appendChild(w4.h("li", { class: "card row between" }, w4.h("div", {}, w4.h("strong", {}, g.title), w4.h("p", { class: "muted" }, "With " + g.with)), open));
    });
  }
  w4.onState(render);
  w4.ready.then(render);
</script>`;
