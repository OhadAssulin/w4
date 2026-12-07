// Screenshot-harness steps for W4 Passwords, acting on the active website tab
// the way a person would (real mouse clicks and typing, so the page and the
// autofill preload see trusted events):
//   pw-click:<css>            click an element (pw-click:frame>><css>: in the page's first iframe)
//   pw-type:<css>|<text>      click a field, then type
//   pw-key:<key>              a key (Enter, ArrowDown, Tab…) into the page
//   pw-dropdown               the fill dropdown: "hidden", or "shown: <title> | <items>"
//   pw-pick:<label>           pick that item in the dropdown
//   pw-vault                  the saved logins: "host user (profile)"
//   pw-frame-js:<code>        run code in the page's first iframe (cross-origin too) and return its result
import type { WebContents } from "electron";
import type { TabManager } from "../oldweb/tabs";
import type { Autofill } from "./autofill/controller";
import { currentVault } from "./vault";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Where `selector` is in the page (CSS px), through the first iframe for "frame>>…". */
async function centerOf(wc: WebContents, selector: string): Promise<{ x: number; y: number } | null> {
  const [outer, inner] = selector.startsWith("frame>>") ? ["iframe", selector.slice(7)] : [null, selector];
  const rectJs = (css: string) => `(() => { const r = document.querySelector(${JSON.stringify(css)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top } : null; })()`;
  if (!outer) return wc.executeJavaScript(rectJs(inner), true);
  const frameBox = (await wc.executeJavaScript(rectJs(outer), true)) as { left: number; top: number } | null;
  const child = wc.mainFrame.frames[0];
  if (!frameBox || !child) return null;
  const at = (await child.executeJavaScript(rectJs(inner), true)) as { x: number; y: number } | null;
  return at ? { x: frameBox.left + at.x, y: frameBox.top + at.y } : null;
}

/**
 * The harness window is hidden, so its pages never have focus, and Chromium
 * holds focus events back until they do. A person's window has focus; DevTools'
 * focus emulation gives the page the same (as Puppeteer does for background tabs).
 */
async function emulateFocus(wc: WebContents): Promise<void> {
  if (wc.debugger.isAttached()) return;
  wc.debugger.attach("1.3");
  await wc.debugger.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
}

async function click(wc: WebContents, selector: string): Promise<string> {
  const at = await centerOf(wc, selector);
  if (!at) return `not found: ${selector}`;
  await emulateFocus(wc);
  wc.focus();
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  wc.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
  wc.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
  await sleep(150);
  return "ok";
}

/** DOM key names → Electron's key codes. */
const KEY_CODES: Record<string, string> = { ArrowDown: "Down", ArrowUp: "Up", ArrowLeft: "Left", ArrowRight: "Right" };

function key(wc: WebContents, dom: string): void {
  const name = KEY_CODES[dom] ?? dom;
  wc.sendInputEvent({ type: "keyDown", keyCode: name });
  if (name === "Enter") wc.sendInputEvent({ type: "char", keyCode: "\r" });
  wc.sendInputEvent({ type: "keyUp", keyCode: name });
}

export async function passwordStep(step: string, tabs: TabManager, autofill: Autofill): Promise<string> {
  const wc = tabs.activeView()?.webContents;
  const [verb = "", ...rest] = step.split(":");
  const arg = rest.join(":");
  if (verb === "pw-dropdown") return autofill.harnessState();
  if (verb === "pw-pick") return autofill.harnessPick(arg);
  if (verb === "pw-vault") {
    const store = await currentVault();
    if (!store) return "no vault";
    return store.logins().map((l) => `${new URL(l.origins[0]!).host} ${l.username || "-"} (${l.profile})`).join(", ") || "empty";
  }
  if (!wc) return "no web page";
  if (verb === "pw-click") return click(wc, arg);
  if (verb === "pw-frame-js") {
    const frame = wc.mainFrame.frames[0];
    if (!frame) return "not found: no iframe";
    return String(await frame.executeJavaScript(`(() => { ${arg} })()`, true).catch((e: Error) => `error: ${e.message}`));
  }
  if (verb === "pw-type") {
    const [selector = "", ...text] = arg.split("|");
    const clicked = await click(wc, selector);
    if (clicked !== "ok") return clicked;
    await wc.insertText(text.join("|"));
    return "ok";
  }
  if (verb === "pw-key") {
    key(wc, arg);
    await sleep(150);
    return "ok";
  }
  return `unknown step ${step}`;
}
