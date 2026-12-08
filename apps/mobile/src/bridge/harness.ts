// Test harness for the phone apps (builds with VITE_W4_HARNESS_URL only).
// Steps come from a small server on the Mac (scripts/ios-harness.mjs,
// android-harness.mjs) and run through the same step runner as the desktop
// harness; results go back to it. "shot:<name>" asks the Mac to screenshot the
// phone; "host:<action>" asks it to do something only the system can (Android:
// the back gesture, Home, a notification tap, a w4:// link). "remember:room" keeps
// the open conversation's id; later steps can say {room} (e.g. host:notify-tap={room}).
export const HARNESS_URL = (import.meta.env.VITE_W4_HARNESS_URL as string | undefined) ?? null;

const post = (path: string, body: unknown) =>
  fetch(`${HARNESS_URL}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/**
 * tick:on (the demos, while the screen records): a 2 px dot in the corner changes every
 * frame, faint enough not to see, so the simulator's recorder keeps every second (it
 * drops still stretches, and its video then drifts from the steps' clock).
 */
function startTicker(): void {
  if (document.getElementById("w4-harness-tick")) return;
  const dot = document.createElement("div");
  dot.id = "w4-harness-tick";
  dot.setAttribute("aria-hidden", "true");
  Object.assign(dot.style, { position: "fixed", right: "0", bottom: "0", width: "2px", height: "2px", opacity: "0.04", pointerEvents: "none", zIndex: "2147483647" });
  document.body.appendChild(dot);
  let on = false;
  const tick = () => {
    on = !on;
    dot.style.background = on ? "#000" : "#fff";
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export async function runHarness(): Promise<void> {
  if (!HARNESS_URL) return;
  const steps = (await (await fetch(`${HARNESS_URL}/steps`)).json()) as string[];
  for (let i = 0; i < 300 && !window.__w4harness; i++) await new Promise((r) => setTimeout(r, 100));
  const vars: Record<string, string> = {};
  for (const raw of steps) {
    const step = raw.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
    const started = Date.now();
    let result: string;
    try {
      if (step.startsWith("shot:")) {
        await new Promise((r) => setTimeout(r, 900));
        result = await (await post("/shot", { name: step.slice(5) })).text();
      } else if (step === "tick:on") {
        startTicker();
        result = "ok";
      } else if (step === "remember:room") {
        const view = JSON.parse((await window.__w4harness?.run("view")) ?? "{}") as { roomId?: string };
        if (view.roomId) vars.room = view.roomId;
        result = view.roomId ? `ok (${view.roomId})` : "error: not in a conversation";
      } else if (step.startsWith("host:")) {
        // A gate the Mac keeps closed answers "not yet" every 25 s: ask again (up to 10 minutes).
        result = "not yet";
        for (let i = 0; i < 24; i++) {
          result = await (await post("/host", { action: step.slice(5) })).text();
          if (result !== "not yet") break;
        }
        if (result === "not yet") result = `timeout: ${step.slice(5)}`;
        await new Promise((r) => setTimeout(r, 600));
      } else {
        result = (await window.__w4harness?.run(step)) ?? "harness not ready";
      }
    } catch (err) {
      result = `error: ${(err as Error).message}`;
    }
    await post("/result", { step, result, ms: Date.now() - started }).catch(() => undefined);
  }
  await post("/done", {}).catch(() => undefined);
}
