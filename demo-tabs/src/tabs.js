// TabManager: each tab is an isolated Chromium page (WebContentsView)
// layered under the HTML toolbar rendered by the window's own webContents.
const { WebContentsView } = require('electron');

const TOOLBAR_HEIGHT = 84;

function normalizeUrl(input) {
  const text = input.trim();
  if (/^[a-z]+:\/\//i.test(text)) return text;
  if (/^[^\s]+\.[^\s]+$/.test(text)) return `https://${text}`;
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

class TabManager {
  constructor(win) {
    this.win = win;
    this.tabs = new Map();
    this.activeId = null;
    this.nextId = 1;
    win.on('resize', () => this.layout());
  }

  create(url = 'https://www.google.com') {
    const id = this.nextId++;
    const view = new WebContentsView({
      webPreferences: { sandbox: true, contextIsolation: true },
    });
    const tab = { id, view, title: 'New Tab', url, favicon: null, loading: true };
    this.tabs.set(id, tab);
    this.win.contentView.addChildView(view);
    this.wireEvents(tab);
    view.webContents.loadURL(normalizeUrl(url));
    this.activate(id);
    return id;
  }

  wireEvents(tab) {
    const wc = tab.view.webContents;
    const update = (patch) => { Object.assign(tab, patch); this.emit(); };
    wc.on('page-title-updated', (_e, title) => update({ title }));
    wc.on('page-favicon-updated', (_e, icons) => update({ favicon: icons[0] || null }));
    wc.on('did-navigate', (_e, url) => update({ url }));
    wc.on('did-navigate-in-page', (_e, url) => update({ url }));
    wc.on('did-start-loading', () => update({ loading: true }));
    wc.on('did-stop-loading', () => update({ loading: false }));
    // Links that try to open a new window become new tabs instead.
    wc.setWindowOpenHandler(({ url }) => {
      this.create(url);
      return { action: 'deny' };
    });
  }

  activate(id) {
    if (!this.tabs.has(id)) return;
    this.activeId = id;
    for (const tab of this.tabs.values()) tab.view.setVisible(tab.id === id);
    this.layout();
    this.emit();
  }

  close(id) {
    const tab = this.tabs.get(id);
    if (!tab) return;
    this.win.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
    this.tabs.delete(id);
    if (this.tabs.size === 0) return this.create();
    if (this.activeId === id) this.activate([...this.tabs.keys()].pop());
    else this.emit();
  }

  navigate(input) {
    this.active()?.view.webContents.loadURL(normalizeUrl(input));
  }

  command(action) {
    const nav = this.active()?.view.webContents.navigationHistory;
    if (!nav) return;
    if (action === 'back' && nav.canGoBack()) nav.goBack();
    if (action === 'forward' && nav.canGoForward()) nav.goForward();
    if (action === 'reload') this.active().view.webContents.reload();
  }

  active() {
    return this.tabs.get(this.activeId);
  }

  layout() {
    const { width, height } = this.win.getContentBounds();
    const bounds = { x: 0, y: TOOLBAR_HEIGHT, width, height: height - TOOLBAR_HEIGHT };
    this.active()?.view.setBounds(bounds);
  }

  emit() {
    const tabs = [...this.tabs.values()].map(({ id, title, url, favicon, loading }) => ({
      id, title, url, favicon, loading,
    }));
    this.win.webContents.send('tabs:update', { tabs, activeId: this.activeId });
  }
}

module.exports = { TabManager };
