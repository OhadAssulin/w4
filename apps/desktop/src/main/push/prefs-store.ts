// The UI's notification choices, kept by the main process so W4 can follow them
// while the UI isn't running (after you quit, in the menu bar). Not secret, but
// muted conversations are yours: readable by you only.
import { app } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PUSH_PREFS, PushPrefsSchema, type PushPrefs } from "./policy";

const file = () => join(app.getPath("userData"), "push-prefs.json");

export function loadPushPrefs(): PushPrefs {
  try {
    if (!existsSync(file())) return DEFAULT_PUSH_PREFS;
    return PushPrefsSchema.parse(JSON.parse(readFileSync(file(), "utf8")));
  } catch {
    return DEFAULT_PUSH_PREFS;
  }
}

export function savePushPrefs(prefs: PushPrefs): void {
  try {
    writeFileSync(file(), JSON.stringify(prefs), { mode: 0o600 });
  } catch (err) {
    console.warn("[push] couldn't save the notification choices:", (err as Error).message);
  }
}
