// "It's really you": Touch ID before a password is shown, copied or exported.
// Passing holds for a minute (several in a row ask once). Macs without Touch ID
// aren't asked (Electron has no Mac-password prompt); they're unlocked Macs,
// as Chrome assumes. The screenshot harness (dev builds only) passes.
import { app, systemPreferences } from "electron";
import { desktopConfig } from "../config";

const GRACE_MS = 60_000;
let until = 0;

export async function confirmOwner(reason: string): Promise<boolean> {
  if (desktopConfig().harness && !app.isPackaged) return true;
  if (Date.now() < until) return true;
  if (process.platform !== "darwin" || !systemPreferences.canPromptTouchID()) return true;
  try {
    await systemPreferences.promptTouchID(reason);
    until = Date.now() + GRACE_MS;
    return true;
  } catch {
    return false;
  }
}
