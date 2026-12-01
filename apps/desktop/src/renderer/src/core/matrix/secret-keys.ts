// Secret storage key cache for matrix-js-sdk's crypto callbacks. Keys live only
// in memory: from bootstrap (new recovery key) or when the user types theirs.
import type { CryptoCallbacks } from "matrix-js-sdk/lib/crypto-api";

const cache = new Map<string, Uint8Array<ArrayBuffer>>();
let fallback: Uint8Array<ArrayBuffer> | null = null;

/** Make a recovery key available for the next secret storage access. */
export function provideSecretKey(key: Uint8Array<ArrayBuffer>): void {
  fallback = key;
}

export function forgetSecretKeys(): void {
  cache.clear();
  fallback = null;
}

export const cryptoCallbacks: CryptoCallbacks = {
  getSecretStorageKey: async ({ keys }) => {
    const ids = Object.keys(keys);
    for (const id of ids) {
      const cached = cache.get(id);
      if (cached) return [id, cached];
    }
    const id = ids[0];
    if (id && fallback) return [id, fallback];
    return null;
  },
  cacheSecretStorageKey: (keyId, _info, key) => {
    cache.set(keyId, key);
  },
};
