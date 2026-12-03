// Web4 for iPhone: install the native bridge, then start the shared desktop UI.
import "./mobile.css";
import { installBridge } from "./bridge";
import { runHarness } from "./bridge/harness";

function showStartupError(err: unknown): void {
  const message = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
  console.error("[w4] startup failed:", message);
  const root = document.getElementById("root");
  if (root) root.innerHTML = `<pre style="padding:60px 20px;white-space:pre-wrap;font:13px ui-monospace,monospace;color:#a2432f">Web4 couldn't start\n\n${message.replace(/</g, "&lt;")}</pre>`;
}

window.addEventListener("error", (e) => showStartupError(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => showStartupError(e.reason));

try {
  await installBridge();
  await import("@/main");
  void runHarness().catch((err: unknown) => console.warn("[w4] harness:", err));
} catch (err) {
  showStartupError(err);
}
