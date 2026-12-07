// The fill dropdown's bridge: what to show comes in, the pick goes out. Only
// this page (W4's own, in its own native view above the website) gets it.
import { contextBridge, ipcRenderer } from "electron";
import { POPUP, type DropdownKey, type PopupModel } from "../shared/autofill";

contextBridge.exposeInMainWorld("w4popup", {
  onModel: (cb: (m: PopupModel) => void) => ipcRenderer.on(POPUP.model, (_e, m: PopupModel) => cb(m)),
  onKey: (cb: (k: DropdownKey) => void) => ipcRenderer.on(POPUP.key, (_e, k: DropdownKey) => cb(k)),
  pick: (ref: string) => ipcRenderer.send(POPUP.pick, ref),
  size: (height: number) => ipcRenderer.send(POPUP.size, height),
});
