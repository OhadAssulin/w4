// How Chromium browsers on macOS encrypt saved passwords and cookie values:
// one key per browser, PBKDF2-HMAC-SHA1 of the secret in its keychain item
// ("Chrome Safe Storage") with salt "saltysalt", 1003 rounds, 16 bytes. Values
// start with "v10", then AES-128-CBC with an IV of 16 spaces. Cookies in a
// database at version 24 or later also start with SHA-256(host_key), which is
// how we know the key is right.
import { createDecipheriv, createHash, pbkdf2Sync } from "node:crypto";

const IV = Buffer.alloc(16, 0x20);
/** Microseconds between 1601-01-01 (Chrome's epoch) and 1970-01-01, in ms. */
const EPOCH_DELTA_MS = 11_644_473_600_000;

/** The key in the keychain doesn't decrypt this browser's data. */
export class WrongKeyError extends Error {
  constructor() {
    super("the key from the keychain doesn't fit");
    this.name = "WrongKeyError";
  }
}

export function deriveKey(secret: string): Buffer {
  return pbkdf2Sync(secret, "saltysalt", 1003, 16, "sha1");
}

/** Decrypted bytes; the value as is if it isn't encrypted; null for an unknown format. Throws WrongKeyError. */
function decryptBytes(value: Uint8Array, key: Buffer): { bytes: Buffer; encrypted: boolean } | null {
  const buf = Buffer.from(value);
  const prefix = buf.subarray(0, 3).toString("latin1");
  if (prefix === "v10") {
    try {
      const d = createDecipheriv("aes-128-cbc", key, IV);
      return { bytes: Buffer.concat([d.update(buf.subarray(3)), d.final()]), encrypted: true };
    } catch {
      throw new WrongKeyError();
    }
  }
  if (/^v\d\d$/.test(prefix)) return null;
  return { bytes: buf, encrypted: false };
}

/** A saved password's value: decrypted, or as is if it was never encrypted; null for a format we don't know. */
export function decryptValue(value: Uint8Array, key: Buffer): string | null {
  return decryptBytes(value, key)?.bytes.toString("utf8") ?? null;
}

/** A cookie's encrypted_value. From database version 24 the plaintext starts with SHA-256(host_key): checked, then dropped. */
export function decryptCookieValue(value: Uint8Array, key: Buffer, hostKey: string, dbVersion: number): string | null {
  const out = decryptBytes(value, key);
  if (!out) return null;
  if (!out.encrypted || dbVersion < 24) return out.bytes.toString("utf8");
  const hash = createHash("sha256").update(hostKey, "utf8").digest();
  if (out.bytes.length < 32 || !out.bytes.subarray(0, 32).equals(hash)) throw new WrongKeyError();
  return out.bytes.subarray(32).toString("utf8");
}

/** Chrome's time (µs since 1601) → ms since 1970; null for 0 ("never"). */
export function chromeTimeToMs(t: number | bigint): number | null {
  const us = typeof t === "bigint" ? t : BigInt(Math.trunc(t));
  if (us <= 0n) return null;
  return Number(us / 1000n) - EPOCH_DELTA_MS;
}

/** ms since 1970 → Chrome's time (µs since 1601). */
export function msToChromeTime(ms: number): bigint {
  return (BigInt(Math.trunc(ms)) + BigInt(EPOCH_DELTA_MS)) * 1000n;
}
