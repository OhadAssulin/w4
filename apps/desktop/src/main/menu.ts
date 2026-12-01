// Application menu: standard macOS roles (so ⌘C/⌘V/⌘Z work in every field),
// without ⌘W/⌘R accelerators that Old Web uses for its tabs.
import { app, Menu, type MenuItemConstructorOptions } from "electron";

export function installMenu(dev: boolean): void {
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" } as MenuItemConstructorOptions] : []),
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        ...(dev ? ([{ role: "reload", accelerator: "CmdOrCtrl+Shift+R" }, { role: "toggleDevTools" }] as MenuItemConstructorOptions[]) : []),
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
  app.setAboutPanelOptions?.({ applicationName: "Web4", applicationVersion: app.getVersion() });
}
