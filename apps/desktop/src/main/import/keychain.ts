// The secret a browser keeps in the macOS keychain ("Chrome Safe Storage"),
// read with @napi-rs/keyring so macOS's prompt names W4 (shelling out to
// `security` would name that tool, and "Always Allow" there would let any
// process read the browser's key). Async, so the main process doesn't freeze
// while the prompt is up. Held only for the import; never stored.
import { AsyncEntry } from "@napi-rs/keyring";
import { app } from "electron";
import { desktopConfig } from "../config";
import type { BrowserSource } from "./sources";
import { brandName } from "../brand";

export async function browserSecret(browser: BrowserSource): Promise<string> {
  // The harness imports fixture profiles encrypted with a known secret (unpackaged builds only).
  const test = process.env.W4_IMPORT_TEST_SECRET;
  if (test && desktopConfig().harness && !app.isPackaged) return test;
  let secret: string | null;
  try {
    secret = await new AsyncEntry(browser.keychain.service, browser.keychain.account).getPassword();
  } catch {
    throw new Error(`macOS didn't let ${brandName()} read ${browser.name}'s passwords (the keychain prompt was declined).`);
  }
  if (!secret) throw new Error(`${browser.name}'s keychain item wasn't found.`);
  return secret;
}
