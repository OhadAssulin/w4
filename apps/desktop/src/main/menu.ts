// Application menu: standard macOS roles (so ⌘C/⌘V/⌘Z work in every field),
// without ⌘W/⌘R accelerators that Old Web uses for its tabs.
import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron";
import { IPC } from "../shared/ipc";

/** A W4 shortcut, as if pressed in the UI (useShortcuts), wherever the keyboard is (a website included). */
const shortcut = (key: string) => () => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (win && !win.isDestroyed()) win.webContents.send(IPC.oldWebShortcut, { key, shift: false });
};

export function installMenu(dev: boolean): void {
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" } as MenuItemConstructorOptions] : []),
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        ...(dev ? ([{ role: "reload", accelerator: "CmdOrCtrl+Shift+R" }, { role: "toggleDevTools" }] as MenuItemConstructorOptions[]) : []),
        // Like Arc: the sidebar docked, or undocked (it slides out at the left edge).
        { label: "Dock or Undock the Sidebar", accelerator: "CmdOrCtrl+\\", click: shortcut("\\") },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Window",
      submenu: [{ role: "minimize" }, { role: "zoom" }, { type: "separator" }, { role: "close", accelerator: "CmdOrCtrl+Shift+W" }, ...(process.platform === "darwin" ? ([{ role: "front" }] as MenuItemConstructorOptions[]) : [])],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  app.setAboutPanelOptions?.({ applicationName: "W4 Agentic Browser", applicationVersion: app.getVersion() });
}
