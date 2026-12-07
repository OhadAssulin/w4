// Application menu: standard macOS roles (so ⌘C/⌘V/⌘Z work in every field),
// without ⌘W/⌘R accelerators that Old Web uses for its tabs. The View menu shows
// your shortcuts (Settings → Shortcuts) as you set them.
import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron";
import { IPC } from "../shared/ipc";
import { accelerator, type Bindings, type ShortcutId } from "../shared/shortcuts";
import { currentBindings, onBindingsChange, sendCommand } from "./shortcuts";

const mac = process.platform === "darwin";
const focused = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

/** A W4 shortcut, as if pressed in the UI (useShortcuts), wherever the keyboard is (a website included). */
const shortcut = (key: string) => () => {
  const win = focused();
  if (win && !win.isDestroyed()) win.webContents.send(IPC.oldWebShortcut, { key, shift: false });
};

/** One of your shortcuts: the UI does it (the key itself is caught before the menu sees it, see shortcuts.ts). */
function yours(label: string, id: ShortcutId, bindings: Bindings): MenuItemConstructorOptions {
  const chord = bindings[id];
  const accel = chord ? accelerator(chord, mac) : undefined;
  return {
    label,
    ...(accel && { accelerator: accel }),
    click: () => {
      const win = focused();
      if (win) sendCommand(win, id);
    },
  };
}

function build(dev: boolean, bindings: Bindings): void {
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: "appMenu" } as MenuItemConstructorOptions] : []),
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        ...(dev ? ([{ role: "reload", accelerator: "CmdOrCtrl+Shift+R" }, { role: "toggleDevTools" }] as MenuItemConstructorOptions[]) : []),
        // Like Arc: the sidebar docked, or undocked (it slides out at the left edge).
        { label: "Dock or Undock the Sidebar", accelerator: "CmdOrCtrl+\\", click: shortcut("\\") },
        yours("Show or Hide the Title Bar", "toggle-title-bar", bindings),
        yours("Show or Hide the Address Bar", "toggle-address-bar", bindings),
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
      submenu: [{ role: "minimize" }, { role: "zoom" }, { type: "separator" }, { role: "close", accelerator: "CmdOrCtrl+Shift+W" }, ...(mac ? ([{ role: "front" }] as MenuItemConstructorOptions[]) : [])],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

export function installMenu(dev: boolean): void {
  build(dev, currentBindings());
  // You changed a shortcut: the menu shows the new one.
  onBindingsChange((bindings) => build(dev, bindings));
  app.setAboutPanelOptions?.({ applicationName: "W4 Agentic Browser", applicationVersion: app.getVersion() });
}
