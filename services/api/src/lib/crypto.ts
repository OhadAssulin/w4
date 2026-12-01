// Small, audited-by-eye crypto helpers built on node:crypto.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export const sha256Hex = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
export const sha256B64url = (value: string) => createHash("sha256").update(value, "utf8").digest("base64url");

export const hmacHex = (key: Buffer | string, value: string) =>
  createHmac("sha256", key).update(value, "utf8").digest("hex");

/** Constant-time string comparison (hashes first, so lengths may differ). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

/** Uniformly random decimal string, e.g. a 6-digit sign-in code. */
export function randomDigits(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += String(randomInt(10));
  return out;
}

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
/** Uniformly random lower-case RFC 4648 base32 string. */
export function randomBase32(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += BASE32[randomInt(32)];
  return out;
}

/** Derives a purpose-bound 32-byte key from a master secret (HKDF-SHA256). */
export function deriveKey(masterSecret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", masterSecret, "w4-api", purpose, 32));
}

/**
 * AES-256-GCM sealing for secrets we must be able to read back (webhook
 * signing secrets). Output: "v1.<iv>.<ciphertext+tag>" in base64url.
 * `context` is bound as associated data, so a ciphertext can't be moved
 * to another row.
 */
export class SecretBox {
  readonly #key: Buffer;

  constructor(key: Buffer) {
    if (key.length !== 32) throw new Error("SecretBox needs a 32-byte key");
    this.#key = key;
  }

  seal(plaintext: string, context: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.#key, iv);
    cipher.setAAD(Buffer.from(context, "utf8"));
    const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final(), cipher.getAuthTag()]);
    return `v1.${iv.toString("base64url")}.${body.toString("base64url")}`;
  }

  open(sealed: string, context: string): string {
    const [version, ivPart, bodyPart] = sealed.split(".");
    if (version !== "v1" || !ivPart || !bodyPart) throw new Error("Unsupported sealed value");
    const iv = Buffer.from(ivPart, "base64url");
    const body = Buffer.from(bodyPart, "base64url");
    if (iv.length !== 12 || body.length < 16) throw new Error("Malformed sealed value");
    const decipher = createDecipheriv("aes-256-gcm", this.#key, iv);
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(body.subarray(body.length - 16));
    return Buffer.concat([decipher.update(body.subarray(0, body.length - 16)), decipher.final()]).toString("utf8");
  }
}
