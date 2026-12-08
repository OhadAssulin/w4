// App AI in the UI, started once by the shell: the gate's state, the card's events, and Summarize from a
// website's right-click menu (desktop).
import { startCards } from "./cards";
import { ai, startAi } from "./store";
import { summarizePage } from "./summarize";

let started = false;

export function startAppAi(): void {
  if (started || !ai) return;
  started = true;
  startAi();
  startCards();
  ai.onPageAction?.(summarizePage);
}
