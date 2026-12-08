// App AI for the W4 UI. Like the other handlers, only the UI's own page is heard and every payload is
// validated (tasks by @w4/ai's TaskSchema, with its size caps). Nothing here logs prompts or results.

import { ipcMain, type BrowserWindow } from "electron";
import { z } from "zod";
import { TaskSchema } from "@w4/ai";
import { AI } from "../../shared/ai";
import { isTrustedSender, trustedHandle } from "../ipc-guard";
import type { AiCore } from "./core";
import { ChoiceSchema, PrefsSchema } from "./state";

const Vendor = z.enum(["gpt", "claude"]);
const RunId = z.string().min(1).max(64);

export function registerAiIpc(win: BrowserWindow, core: Promise<AiCore>): void {
  const trusted = trustedHandle(win);
  const handle = (channel: string, fn: (c: AiCore, arg: unknown) => unknown) => trusted(channel, async (_e, arg) => fn(await core, arg));
  const on = (channel: string, fn: (c: AiCore, arg: unknown) => void) =>
    ipcMain.on(channel, (e, arg) => {
      if (!isTrustedSender(win, e)) return;
      void core.then((c) => fn(c, arg)).catch((err: Error) => console.warn(`[ai] rejected ${channel}:`, err.message));
    });

  handle(AI.state, (c) => c.refresh());
  handle(AI.setEnabled, (c, arg) => c.setEnabled(z.boolean().parse(arg)));
  handle(AI.detect, (c) => c.detect());
  handle(AI.test, (c) => c.test());
  handle(AI.setSource, (c, arg) => c.setSource(z.enum(["device", "keys"]).parse(arg)));
  handle(AI.setKey, (c, arg) => {
    const { vendor, key } = z.object({ vendor: Vendor, key: z.string().min(1).max(500) }).parse(arg);
    return c.setKey(vendor, key);
  });
  handle(AI.removeKey, (c, arg) => c.removeKey(Vendor.parse(arg)));
  handle(AI.setModel, (c, arg) => c.setModel(ChoiceSchema.parse(arg)));
  handle(AI.setPrefs, (c, arg) => c.setPrefs(PrefsSchema.partial().parse(arg)));
  handle(AI.noteSeen, (c, arg) => c.noteSeen(z.string().min(1).max(255).parse(arg)));
  on(AI.run, (c, arg) => {
    const { id, task } = z.object({ id: RunId, task: TaskSchema }).parse(arg);
    c.run(id, task);
  });
  on(AI.cancel, (c, arg) => c.cancel(RunId.parse(arg)));
}
