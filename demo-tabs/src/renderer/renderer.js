const tabsEl = document.getElementById('tabs');
const address = document.getElementById('address');

function renderTab(tab, activeId) {
  const el = document.createElement('div');
  el.className = `tab${tab.id === activeId ? ' active' : ''}`;
  el.onclick = () => window.tabsApi.activate(tab.id);

  const icon = document.createElement(tab.favicon && !tab.loading ? 'img' : 'span');
  icon.className = tab.loading ? 'icon spinner' : 'icon';
  if (tab.favicon && !tab.loading) icon.src = tab.favicon;

  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = tab.title || tab.url;

  const close = document.createElement('button');
  close.className = 'close';
  close.textContent = '×';
  close.onclick = (e) => { e.stopPropagation(); window.tabsApi.close(tab.id); };

  el.append(icon, title, close);
  return el;
}

window.tabsApi.onUpdate(({ tabs, activeId }) => {
  tabsEl.replaceChildren(...tabs.map((t) => renderTab(t, activeId)));
  const active = tabs.find((t) => t.id === activeId);
  if (active && document.activeElement !== address) address.value = active.url;
});

document.getElementById('new-tab').onclick = () => window.tabsApi.create();
document.querySelectorAll('[data-cmd]').forEach((btn) => {
  btn.onclick = () => window.tabsApi.command(btn.dataset.cmd);
});
address.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { window.tabsApi.navigate(address.value); address.blur(); }
});
address.addEventListener('focus', () => address.select());
