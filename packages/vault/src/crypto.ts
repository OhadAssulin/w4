// Item encryption, the same on the desktop (Node's WebCrypto) and on phones
// (the web view's): AES-256-GCM under a key derived from the vault key
// (HKDF-SHA256, "w4.vault.items.v1"), a random 12-byte nonce per write, and
// the account and item id as additional data, so a stored item can't be
// passed off as another item or another account's. Plaintext is padded to
// 256-byte steps, so a ciphertext's size says little about what's in it.
//   sealed = "v1." + base64(nonce) + "." + base64(ciphertext + tag)
import { fromBase64, toBase64 } from "./bytes";
import { VaultItem } from "./item";

const ITEM_INFO = "w4.vault.items.v1";
const PAD = 256;
const enc = new TextEncoder();
const dec = new TextDecoder();

export interface VaultKey {
  /** The 32 random bytes (what's wrapped by the keychain, or synced). */
  raw: Uint8Array<ArrayBuffer>;
  itemKey: CryptoKey;
}

export function newVaultKeyBytes(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(32));
}

export async function openVaultKey(raw: Uint8Array<ArrayBuffer>): Promise<VaultKey> {
  if (raw.length !== 32) throw new Error("A vault key is 32 bytes");
  const master = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const itemKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: enc.encode(ITEM_INFO) },
    master,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { raw, itemKey };
}

/** The additional data: which account and which item this ciphertext is. */
const aad = (scope: string, id: string) => enc.encode(`w4.vault.v1:${scope}:${id}`);

/** JSON, then spaces up to the next 256 bytes (JSON.parse ignores them). */
function padded(item: VaultItem): Uint8Array<ArrayBuffer> {
  const json = enc.encode(JSON.stringify(item));
  const out = new Uint8Array(Math.ceil((json.length + 1) / PAD) * PAD).fill(0x20);
  out.set(json);
  return out;
}

export async function sealItem(key: VaultKey, scope: string, item: VaultItem): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: aad(scope, item.id) }, key.itemKey, padded(item));
  return `v1.${toBase64(nonce)}.${toBase64(new Uint8Array(ct))}`;
}

/** Decrypts item `id`; throws if it was tampered with, belongs elsewhere, or isn't a valid item. */
export async function openItem(key: VaultKey, scope: string, id: string, sealed: string): Promise<VaultItem> {
  const [v, nonce, ct] = sealed.split(".");
  if (v !== "v1" || !nonce || !ct) throw new Error("Unknown item format");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(nonce), additionalData: aad(scope, id) }, key.itemKey, fromBase64(ct));
  const item = VaultItem.parse(JSON.parse(dec.decode(plain)));
  if (item.id !== id) throw new Error("Item id mismatch");
  return item;
}
