const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { TabManager } = require('./tabs');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    title: 'Chatush – Tabs Demo',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true,
      contextIsolation: true,
    },
  });

  const tabs = new TabManager(win);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.once('did-finish-load', () => {
    tabs.create('https://news.ycombinator.com');
    tabs.create('https://en.wikipedia.org/wiki/Web_browser');
    tabs.create('https://github.com');
  });

  ipcMain.on('tabs:new', (_e, url) => tabs.create(url));
  ipcMain.on('tabs:activate', (_e, id) => tabs.activate(id));
  ipcMain.on('tabs:close', (_e, id) => tabs.close(id));
  ipcMain.on('tabs:navigate', (_e, input) => tabs.navigate(input));
  ipcMain.on('tabs:command', (_e, action) => tabs.command(action));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
