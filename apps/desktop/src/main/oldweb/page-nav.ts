// Moving a website's page (a tab's or a room layout's website area's): the
// browser commands, and loading an address.
import type { WebContents } from "electron";
import type { OldWebCommand } from "../../shared/ipc";

/** Back and forward (when there's somewhere to go), reload, stop. */
export function runCommand(wc: WebContents, cmd: OldWebCommand): void {
  const nav = wc.navigationHistory;
  if (cmd === "back" && nav.canGoBack()) nav.goBack();
  if (cmd === "forward" && nav.canGoForward()) nav.goForward();
  if (cmd === "reload") wc.reload();
  if (cmd === "stop") wc.stop();
}

/** Loads `url`; a page that fails to load shows its own error, so that isn't an error here. */
export function loadPage(wc: WebContents, url: string): void {
  void wc.loadURL(url).catch(() => undefined);
}
