// Screenshot harness (W4_SCREENSHOT=<dir>): drives the real UI with a tiny step
// DSL (see renderer/src/harness/steps.ts) and saves PNGs with capturePage on
// "shot:<name>" steps. The window stays hidden but keeps painting
// (paintWhenInitiallyHidden). "mail-code:<email>" reads a sign-in code from
// Mailpit (dev only) and pastes it into the code input.
import { app, nativeImage, type BrowserWindow, type NativeImage, type WebContentsView } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TabManager } from "./oldweb/tabs";
import type { AreaViews } from "./oldweb/area-views";
import type { Rect } from "../shared/ipc";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function loadSteps(): string[] {
  if (process.env.W4_HARNESS_SCRIPT) return JSON.parse(readFileSync(process.env.W4_HARNESS_SCRIPT, "utf8")) as string[];
  return (process.env.W4_HARNESS_STEPS ?? "ready|shot:welcome").split("|").filter(Boolean);
}

export async function runHarness(win: BrowserWindow, tabs: TabManager, dir: string, areas?: AreaViews): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const exec = <T>(js: string) => win.webContents.executeJavaScript(js, true) as Promise<T>;
  const run = (step: string) => exec<string>(`window.__w4harness.run(${JSON.stringify(step)})`);
  win.webContents.on("console-message", (details) => {
    if (details.level === "error" || details.level === "warning" || /\[w4\]|\[session\]/.test(details.message)) {
      console.log(`[renderer:${details.level}] ${details.message.slice(0, 600)}`);
    }
  });
  try {
    await waitFor(() => exec<boolean>("Boolean(window.__w4harness && window.__w4harness.ready())"), 90_000);
    for (const step of loadSteps()) {
      const started = Date.now();
      let result: string;
      if (step.startsWith("mail-code:")) {
        const code = await mailCode(step.slice("mail-code:".length), started);
        result = await run(`code:${code}`);
      } else if (step.startsWith("app-js:")) {
        result = await inApp(win, exec, step.slice("app-js:".length));
      } else if (step.startsWith("app-js@")) {
        // app-js@<app title>|<code>: in that app, wherever it is (inline or in the side panel).
        const [title = "", ...code] = step.slice("app-js@".length).split("|");
        result = await inApp(win, exec, code.join("|"), title);
      } else if (step.startsWith("web-key:")) {
        // ⌘<key> typed into the website itself (tests shortcut forwarding).
        const view = tabs.activeView();
        if (view) {
          view.webContents.focus();
          const keyCode = step.slice("web-key:".length).toUpperCase();
          view.webContents.sendInputEvent({ type: "keyDown", keyCode, modifiers: ["meta"] });
          view.webContents.sendInputEvent({ type: "keyUp", keyCode, modifiers: ["meta"] });
        }
        result = view ? "ok" : "no web page";
      } else if (step === "web-menu" || step.startsWith("web-menu:")) {
        // What right-clicking the website offers (built as it would show, not shown), and that the page
        // listens for it; web-menu:<label> clicks that item.
        const view = tabs.activeView();
        const plain = { x: 20, y: 20, linkURL: "", srcURL: "", mediaType: "none", isEditable: false, selectionText: "" } as Electron.ContextMenuParams;
        const items = (tabs.activeMenu(plain) ?? []).filter((i) => i.label);
        const labels = items.map((i) => `${i.label}${i.enabled === false ? " (off)" : ""}`).join(" | ");
        const pick = step.startsWith("web-menu:") ? items.find((i) => i.label === step.slice("web-menu:".length)) : undefined;
        if (pick) (pick.click as (() => void) | undefined)?.();
        result = !view
          ? "no web page"
          : view.webContents.listenerCount("context-menu") === 0
            ? "failed: the page has no right-click menu"
            : step.startsWith("web-menu:") && !pick
              ? `not found: "${step.slice(9)}" in ${labels}`
              : `ok (${labels})`;
      } else if (step.startsWith("area-menu:")) {
        // area-menu:<n>|<label>: the n-th website area's right-click menu (built as it would show); clicks that item.
        const [n = "1", label = ""] = step.slice("area-menu:".length).split("|");
        const plain = { x: 20, y: 20, linkURL: "", srcURL: "", mediaType: "none", isEditable: false, selectionText: "" } as Electron.ContextMenuParams;
        const items = (areas?.menuFor(Number(n), plain) ?? []).filter((i) => i.label);
        const labels = items.map((i) => `${i.label}${i.enabled === false ? " (off)" : ""}`).join(" | ");
        const pick = label ? items.find((i) => i.label === label) : undefined;
        if (pick) (pick.click as (() => void) | undefined)?.();
        result = !items.length ? "not found: no website area" : label && !pick ? `not found: "${label}" in ${labels}` : `ok (${labels})`;
      } else if (step.startsWith("web-js:")) {
        result = await inWebPage(tabs, step.slice("web-js:".length));
      } else if (step === "close-window" || step === "dock-click") {
        // The red button (on a Mac the window hides, W4 keeps running), then the Dock icon.
        if (step === "close-window") win.close();
        else app.emit("activate");
        await sleep(600);
        result = win.isDestroyed() ? "failed: the window is gone" : `ok (visible=${win.isVisible()})`;
      } else if (step.startsWith("area-wait:")) {
        // area-wait:<n>|<title>: until the n-th website area's page has that title (it followed, or didn't move).
        const [n = "1", ...title] = step.slice("area-wait:".length).split("|");
        result = await areaTitle(areas, Number(n), title.join("|"));
      } else if (step.startsWith("area-web-js:")) {
        // area-web-js:<n>|<code>: in the n-th website area showing (1 = the first), e.g. its location.
        const [n = "1", ...code] = step.slice("area-web-js:".length).split("|");
        result = await inAreaPage(areas, Number(n), code.join("|"));
      } else {
        result = await run(step);
      }
      if (step.startsWith("shot:")) {
        await sleep(Number(process.env.W4_HARNESS_SETTLE ?? 900));
        try {
          // "shot:name@selector" crops to one element (e.g. @main: the conversation without the sidebar).
          const [name = "shot", selector] = step.slice(5).split("@");
          const full = await capture(win, tabs, areas);
          const image = selector ? await cropTo(win, full, selector) : full;
          writeFileSync(join(dir, `${name}.png`), image.toPNG());
        } catch (err) {
          result = `capture failed: ${(err as Error).message}`;
        }
      }
      console.log(`[harness] ${step} → ${result} (${Date.now() - started} ms)`);
    }
  } catch (err) {
    console.error("[harness] failed:", err);
    process.exitCode = 1;
  } finally {
    if (!process.env.W4_HARNESS_KEEP_OPEN) app.quit();
  }
}

async function areaTitle(areas: AreaViews | undefined, n: number, want: string): Promise<string> {
  let seen = "";
  for (let i = 0; i < 240; i++) {
    const shown = (areas?.visible() ?? []).sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
    seen = shown[n - 1]?.view.webContents.getTitle() ?? "";
    if (seen === want) return "ok";
    await sleep(250);
  }
  return `timeout: the page is "${seen}"`;
}

/** Runs code in a room layout's website area (the n-th showing, left to right) and returns its result. */
async function inAreaPage(areas: AreaViews | undefined, n: number, code: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const shown = (areas?.visible() ?? []).sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
    const view = shown[n - 1]?.view;
    if (view && !view.webContents.isLoading()) {
      try {
        return String(await view.webContents.executeJavaScript(`(() => { ${code} })()`, true)).slice(0, 400);
      } catch (err) {
        return `error: ${(err as Error).message}`;
      }
    }
    await sleep(250);
  }
  return "no website area";
}

/** Runs code in the open Old Web page and returns its result as text. */
async function inWebPage(tabs: TabManager, code: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const view = tabs.activeView();
    if (view && !view.webContents.isLoading()) {
      try {
        return String(await view.webContents.executeJavaScript(`(() => { ${code} })()`, true)).slice(0, 400);
      } catch (err) {
        return `error: ${(err as Error).message}`;
      }
    }
    await sleep(250);
  }
  return "no web page";
}

/**
 * Runs code inside an MCP App frame (w4app:// origin) and returns its result as text:
 * the app with that title, else the first one on screen (a hidden tab doesn't count).
 * The UI says which app frames are showing (frames are named "w4app:<title>").
 */
async function inApp(win: BrowserWindow, exec: <T>(js: string) => Promise<T>, code: string, title?: string): Promise<string> {
  // "last": the newest app showing (its title is the agent's choice).
  const named = title && title !== "last";
  const showing = `[...document.querySelectorAll('iframe[name^="w4app:"]')].filter((f) => f.getClientRects().length && f.getBoundingClientRect().width > 0${
    named ? ` && f.name === ${JSON.stringify(`w4app:${title}`)}` : ""
  }).map((f) => f.src)${title === "last" ? ".reverse()" : ""}`;
  for (let i = 0; i < 40; i++) {
    const srcs = await exec<string[]>(showing).catch(() => [] as string[]);
    const frames = win.webContents.mainFrame.framesInSubtree.filter((f) => f.url.startsWith("w4app://"));
    const frame = srcs.map((src) => frames.find((f) => f.url === src || f.url.startsWith(src))).find(Boolean);
    if (frame) {
      try {
        const value: unknown = await frame.executeJavaScript(`Promise.resolve((async () => { ${code} })()).then((v) => JSON.stringify(v))`, true);
        return String(value).slice(0, 400);
      } catch (err) {
        return `error: ${(err as Error).message}`;
      }
    }
    await sleep(250);
  }
  return title ? `no app frame "${title}"` : "no app frame";
}

interface MailList {
  messages: { ID: string; To: { Address: string }[]; Created: string }[];
}

/** Dev only: newest 6-digit code sent to `email` (polls Mailpit for up to 30 s). */
async function mailCode(email: string, since: number): Promise<string> {
  const base = process.env.W4_MAILPIT_URL ?? "http://localhost:8025";
  for (let i = 0; i < 60; i++) {
    const list = (await (await fetch(`${base}/api/v1/messages?limit=20`)).json()) as MailList;
    const msg = list.messages.find((m) => m.To.some((t) => t.Address.toLowerCase() === email.toLowerCase()) && Date.parse(m.Created) >= since - 120_000);
    if (msg) {
      const full = (await (await fetch(`${base}/api/v1/message/${msg.ID}`)).json()) as { Text?: string; HTML?: string };
      const code = `${full.Text ?? ""} ${full.HTML ?? ""}`.match(/\b(\d{6})\b/)?.[1];
      if (code) return code;
    }
    await sleep(500);
  }
  throw new Error(`no sign-in code for ${email}`);
}

async function waitFor(check: () => Promise<boolean>, timeout: number): Promise<void> {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (await check().catch(() => false)) return;
    await sleep(250);
  }
  throw new Error("timed out waiting for the UI");
}

/** Crops a 1440-wide capture to an element's box. */
async function cropTo(win: BrowserWindow, image: NativeImage, selector: string): Promise<NativeImage> {
  const box = JSON.parse(
    await win.webContents.executeJavaScript(`JSON.stringify(document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect() ?? null)`, true),
  ) as { x: number; y: number; width: number; height: number } | null;
  if (!box) return image;
  const [width = 1440] = win.getContentSize();
  const scale = image.getSize().width / width;
  return image.crop({ x: Math.round(box.x * scale), y: Math.round(box.y * scale), width: Math.round(box.width * scale), height: Math.round(box.height * scale) });
}

/** Captures the UI at 1440 px wide and pastes the web pages showing (Old Web's tab, layouts' website areas) in place. */
async function capture(win: BrowserWindow, tabs: TabManager, areas?: AreaViews): Promise<NativeImage> {
  const [width = 1440] = win.getContentSize();
  const scale = 1440 / width;
  let image = (await win.webContents.capturePage()).resize({ width: 1440, quality: "best" });
  const pages: { view: WebContentsView; bounds: Rect }[] = [...(areas?.visible() ?? [])];
  const rect = tabs.activeBounds();
  const view = tabs.activeView();
  if (rect && view) pages.push({ view, bounds: rect });
  for (const p of pages) {
    const target = { x: Math.round(p.bounds.x * scale), y: Math.round(p.bounds.y * scale), width: Math.round(p.bounds.width * scale), height: Math.round(p.bounds.height * scale) };
    if (target.width < 1 || target.height < 1) continue;
    const page = (await p.view.webContents.capturePage()).resize({ width: target.width, height: target.height, quality: "best" });
    image = composite(image, page, target);
  }
  return image;
}

function composite(base: NativeImage, overlay: NativeImage, at: { x: number; y: number }): NativeImage {
  const { width: bw, height: bh } = base.getSize();
  const { width: ow, height: oh } = overlay.getSize();
  const out = Buffer.from(base.toBitmap());
  const src = overlay.toBitmap();
  for (let row = 0; row < oh && at.y + row < bh; row++) {
    const len = Math.min(ow, bw - at.x) * 4;
    if (len <= 0) break;
    src.copy(out, ((at.y + row) * bw + at.x) * 4, row * ow * 4, row * ow * 4 + len);
  }
  return nativeImage.createFromBitmap(out, { width: bw, height: bh });
}
