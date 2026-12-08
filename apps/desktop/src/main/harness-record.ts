// W4_RECORD=<dir> (with the harness): the window's frames while the steps run, as
// JPEGs about ten a second, each named by when it was taken (ms since 1970), so a
// demo video lines it up with other devices (apps/mobile/scripts/compose-mac-demo.py).
import type { BrowserWindow } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** Starts recording if W4_RECORD is set; returns what stops it. */
export function startRecording(win: BrowserWindow): () => void {
  const dir = process.env.W4_RECORD;
  if (!dir) return () => undefined;
  mkdirSync(dir, { recursive: true });
  let on = true;
  void (async () => {
    while (on && !win.isDestroyed()) {
      const at = Date.now();
      try {
        const image = (await win.webContents.capturePage()).resize({ width: 1440, quality: "good" });
        writeFileSync(join(dir, `${at}.jpg`), image.toJPEG(84));
      } catch {
        // A frame lost (the window closing): the next one follows.
      }
      await sleep(Math.max(0, 100 - (Date.now() - at)));
    }
  })();
  return () => {
    on = false;
  };
}
