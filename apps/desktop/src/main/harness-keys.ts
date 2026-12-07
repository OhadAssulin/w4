// Screenshot-harness steps for keys and the window (see harness.ts):
//   ui-chord:<mods+Key>        a real key press in the UI ("shift+meta+B")
//   web-chord:<mods+Key>       the same, in the website that's open (it has the keyboard)
//   app-menu                   the View menu as built: "label=accelerator | …"
//   app-menu-click:<label>     chooses a View menu item
//   window-state               the window: full screen, visible, focused, where
//   window-fullscreen:on|off   the window's own full screen (as the green button would)
//   expect-fullscreen:on|off   once macOS's animation is over, is the window full screen?
//   web-fullscreen:on|off      the page asks for full screen itself (a video's button), or leaves it
//   cursor:<x>,<y>|off         the real cursor, as the main process sees it (top-edge.ts), is there in the UI
//   web-bounds                 where the website's page is drawn (UI px)
import { Menu, type BrowserWindow, type WebContents } from "electron";
import { setTimeout as sleep } from "node:timers/promises";
import type { TabManager } from "./oldweb/tabs";
import { topEdgeOf } from "./top-edge";

type Modifier = "shift" | "control" | "alt" | "meta";

function press(wc: WebContents, chord: string): void {
  const parts = chord.split("+");
  const keyCode = parts.pop() ?? "";
  const modifiers = parts as Modifier[];
  wc.sendInputEvent({ type: "keyDown", keyCode, modifiers });
  wc.sendInputEvent({ type: "keyUp", keyCode, modifiers });
}

const viewMenu = () => Menu.getApplicationMenu()?.items.find((i) => i.label === "View")?.submenu?.items ?? [];

async function setWindowFullScreen(win: BrowserWindow, on: boolean): Promise<string> {
  if (!win.isVisible()) return "failed: the window is hidden (run with W4_HARNESS_SIDE=left)";
  if (win.isFullScreen() !== on) {
    const done = new Promise<void>((resolve) => (on ? win.once("enter-full-screen", () => resolve()) : win.once("leave-full-screen", () => resolve())));
    win.setFullScreen(on);
    await Promise.race([done, sleep(6000)]);
    await sleep(600);
  }
  return win.isFullScreen() === on ? "ok" : `failed: the window is ${on ? "not " : ""}full screen`;
}

async function expectFullScreen(win: BrowserWindow, on: boolean): Promise<string> {
  // Long enough for a wrong exit to have happened (macOS animates it), then a little longer to arrive.
  await sleep(1800);
  for (let i = 0; i < 20 && win.isFullScreen() !== on; i++) await sleep(200);
  return win.isFullScreen() === on ? "ok" : `failed: the window is ${win.isFullScreen() ? "" : "not "}full screen`;
}

/** Runs `step` if it's one of these; null if it isn't. */
export async function keyStep(step: string, win: BrowserWindow, tabs: TabManager): Promise<string | null> {
  const at = step.indexOf(":");
  const verb = at < 0 ? step : step.slice(0, at);
  const arg = at < 0 ? "" : step.slice(at + 1);
  switch (verb) {
    case "app-menu":
      return viewMenu()
        .filter((i) => i.label)
        .map((i) => `${i.label}=${i.accelerator ?? ""}`)
        .join(" | ");
    case "ui-chord":
      win.webContents.focus();
      press(win.webContents, arg);
      await sleep(200);
      return "ok";
    case "web-chord": {
      const view = tabs.activeView();
      if (!view) return "no web page";
      view.webContents.focus();
      press(view.webContents, arg);
      await sleep(200);
      return "ok";
    }
    case "app-menu-click": {
      const item = viewMenu().find((i) => i.label === arg);
      if (!item) return `not found: "${arg}" in the View menu`;
      item.click();
      await sleep(200);
      return "ok";
    }
    case "cursor": {
      const [x, y] = arg.split(",").map(Number);
      topEdgeOf(win).simulate(arg === "off" || x === undefined || y === undefined ? null : { x, y });
      await sleep(100);
      return "ok";
    }
    case "web-bounds":
      return JSON.stringify(tabs.activeBounds());
    case "window-state":
      return `fullscreen=${win.isFullScreen()} visible=${win.isVisible()} focused=${win.isFocused()} bounds=${JSON.stringify(win.getBounds())}`;
    case "window-fullscreen":
      return setWindowFullScreen(win, arg === "on");
    case "expect-fullscreen":
      return expectFullScreen(win, arg === "on");
    case "web-fullscreen": {
      const view = tabs.activeView();
      if (!view) return "no web page";
      const js = arg === "on" ? "document.documentElement.requestFullscreen()" : "document.exitFullscreen()";
      const result = await view.webContents.executeJavaScript(`${js}.then(() => "ok", (e) => "failed: " + e.message)`, true);
      await sleep(400);
      return String(result);
    }
    default:
      return null;
  }
}
