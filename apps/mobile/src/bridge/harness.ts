// Test harness for the iPhone app (builds with VITE_W4_HARNESS_URL only).
// Steps come from a small server on the Mac (scripts/ios-harness.mjs) and run
// through the same step runner as the desktop harness; results go back to it,
// and "shot:<name>" asks the Mac to screenshot the simulator.
export const HARNESS_URL = (import.meta.env.VITE_W4_HARNESS_URL as string | undefined) ?? null;

const post = (path: string, body: unknown) =>
  fetch(`${HARNESS_URL}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export async function runHarness(): Promise<void> {
  if (!HARNESS_URL) return;
  const steps = (await (await fetch(`${HARNESS_URL}/steps`)).json()) as string[];
  for (let i = 0; i < 300 && !window.__w4harness; i++) await new Promise((r) => setTimeout(r, 100));
  for (const step of steps) {
    const started = Date.now();
    let result: string;
    try {
      if (step.startsWith("shot:")) {
        await new Promise((r) => setTimeout(r, 900));
        result = await (await post("/shot", { name: step.slice(5) })).text();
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
