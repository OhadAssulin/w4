// W4 for iPhone and Android: install the native bridge, then start the shared desktop UI.
import "./mobile.css";
import { installBridge } from "./bridge";
import { runHarness } from "./bridge/harness";
import { followTheme } from "./bridge/system-bars";
import { readBrandCache } from "@/core/brand-cache";

function showStartupError(err: unknown): void {
  const message = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
  console.error("[w4] startup failed:", message);
  const root = document.getElementById("root");
  if (root) root.innerHTML = `<pre style="padding:60px 20px;white-space:pre-wrap;font:13px ui-monospace,monospace;color:#a2432f">${readBrandCache().name.replace(/</g, "&lt;")} couldn't start\n\n${message.replace(/</g, "&lt;")}</pre>`;
}

// Only while starting: once the UI is up, a stray error is logged, not shown instead of the whole app.
let started = false;
window.addEventListener("error", (e) => (started ? console.error("[w4]", e.error ?? e.message) : showStartupError(e.error ?? e.message)));
window.addEventListener("unhandledrejection", (e) => (started ? console.error("[w4] unhandled:", e.reason) : showStartupError(e.reason)));

try {
  await installBridge();
  await import("@/main");
  followTheme();
  started = true;
  void runHarness().catch((err: unknown) => console.warn("[w4] harness:", err));
} catch (err) {
  showStartupError(err);
}
