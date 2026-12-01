// Exposes a minimal, explicit API to the toolbar UI (no raw ipcRenderer).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tabsApi', {
  create: (url) => ipcRenderer.send('tabs:new', url),
  activate: (id) => ipcRenderer.send('tabs:activate', id),
  close: (id) => ipcRenderer.send('tabs:close', id),
  navigate: (input) => ipcRenderer.send('tabs:navigate', input),
  command: (action) => ipcRenderer.send('tabs:command', action),
  onUpdate: (cb) => ipcRenderer.on('tabs:update', (_e, state) => cb(state)),
});
