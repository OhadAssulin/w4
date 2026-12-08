// Autofill inside websites: runs in every frame of every website (tabs and
// room layouts' website areas), in the isolated world: the page can't reach
// it, and it exposes nothing to the page. The logic is @w4/vault/dom's
// runAutofill (the phones inject the same); here it talks to the main process
// over Electron's IPC. Passwords arrive only when you pick a login in W4's own dropdown.
import { ipcRenderer } from "electron";
import { runAutofill } from "@w4/vault/dom";
import { AF } from "../shared/autofill";

runAutofill({
  send: (kind, payload) => (payload === undefined ? ipcRenderer.send(AF[kind]) : ipcRenderer.send(AF[kind], payload)),
  onMessage(cb) {
    ipcRenderer.on(AF.fill, (_e, req: unknown) => cb("fill", req));
    ipcRenderer.on(AF.popup, (_e, open: unknown) => cb("popup", open));
  },
});
