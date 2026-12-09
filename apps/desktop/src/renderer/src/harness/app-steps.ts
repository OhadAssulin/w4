// Harness steps inside an agent's app (its frame is sandboxed: the harness can't
// reach in, so it asks the app runtime, which presses like a person would):
//   app-press:<text>                 press the button whose text or label starts with it
//   app-press:<text>@<option>        …in the card of that option, e.g. app-press:Like@Palácio de Seteais
//   app-show:<text>@<option>         scrolls to it without pressing (e.g. to show someone else's like)
//   app-wait:<text>                  until the app shows that text (up to 4 minutes: an agent may be answering)
import { sleep } from "./dom";

let nextId = 1;

/** The app frame showing (the biggest visible one). */
function appFrame(): HTMLIFrameElement | null {
  const frames = [...document.querySelectorAll<HTMLIFrameElement>("iframe[title]")].filter((f) => {
    const r = f.getBoundingClientRect();
    return r.width > 40 && r.height > 40 && f.contentWindow;
  });
  return frames.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0] ?? null;
}

/** Asks the app runtime (w4/harness/press); its answer comes back as a "w4/harness" message. */
type Answer = { pressed?: boolean; shown?: boolean; found?: boolean; label?: string; error?: string };

function ask(frame: HTMLIFrameElement, params: Record<string, string>, timeoutMs = 4000, method = "w4/harness/press"): Promise<Answer | null> {
  const id = `harness-${nextId++}`;
  return new Promise((resolve) => {
    const done = (v: Parameters<typeof resolve>[0]) => {
      window.removeEventListener("message", onMessage);
      clearTimeout(timer);
      resolve(v);
    };
    const onMessage = (e: MessageEvent) => {
      const m = e.data as { type?: string; id?: string; result?: Answer };
      if (e.source === frame.contentWindow && m?.type === "w4/harness" && m.id === id) done(m.result ?? null);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    window.addEventListener("message", onMessage);
    frame.contentWindow?.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
  });
}

async function press(arg: string, show = false): Promise<string> {
  const at = arg.indexOf("@");
  const [text, within] = at < 0 ? [arg, ""] : [arg.slice(0, at), arg.slice(at + 1)];
  // The app may still be loading (or re-rendering after a sync): try for a while.
  for (let i = 0; i < 40; i++) {
    const frame = appFrame();
    const r = frame ? await ask(frame, { text, within, ...(show ? { show: "1" } : {}) }) : null;
    if (r?.pressed || r?.shown) return `ok (${r.label})`;
    await sleep(500);
  }
  return `not found: "${text}"${within ? ` in ${within}` : ""} in the app`;
}

async function waitFor(text: string): Promise<string> {
  for (let i = 0; i < 480; i++) {
    const frame = appFrame();
    if (frame && (await ask(frame, { text }, 2000, "w4/harness/has"))?.found) return "ok";
    await sleep(500);
  }
  return `not in the app: "${text}"`;
}

export async function appStep(verb: string, arg: string): Promise<string | null> {
  switch (verb) {
    case "app-press":
      return press(arg);
    case "app-show":
      return press(arg, true);
    case "app-wait":
      return waitFor(arg);
    default:
      return null;
  }
}
