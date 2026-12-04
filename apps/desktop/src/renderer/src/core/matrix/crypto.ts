// Crypto UX: recovery key + cross-signing at onboarding, recovery on new
// devices, and SAS emoji verification with another device.
import { decodeRecoveryKey, type GeneratedSecretStorageKey } from "matrix-js-sdk/lib/crypto-api";
import { mx } from "./client";
import { provideSecretKey } from "./secret-keys";

export interface CryptoStatus {
  /** The account has cross-signing keys on the server. */
  accountHasCrossSigning: boolean;
  /** This device is cross-signed by the account (trusted). */
  deviceVerified: boolean;
  /** Secret storage (recovery key) is set up for the account. */
  hasRecovery: boolean;
  /** Key backup is active on this device. */
  backupActive: boolean;
}

export async function cryptoStatus(): Promise<CryptoStatus> {
  const client = mx();
  const crypto = client.getCrypto();
  if (!crypto) return { accountHasCrossSigning: false, deviceVerified: false, hasRecovery: false, backupActive: false };
  const userId = client.getSafeUserId();
  const [hasKeys, device, ssss, backup] = await Promise.all([
    crypto.userHasCrossSigningKeys(userId, true),
    crypto.getDeviceVerificationStatus(userId, client.getDeviceId() ?? ""),
    crypto.isSecretStorageReady(),
    crypto.getActiveSessionBackupVersion(),
  ]);
  return {
    accountHasCrossSigning: hasKeys,
    deviceVerified: Boolean(device?.crossSigningVerified),
    hasRecovery: ssss,
    backupActive: backup !== null,
  };
}

/** Formats a recovery key for display in groups of four. */
export function formatRecoveryKey(key: string): string {
  return key.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

/**
 * First sign-in: creates cross-signing keys, secret storage protected by a new
 * recovery key, and server-side key backup. Returns the key to show once.
 */
export async function bootstrapEncryption(): Promise<string> {
  const crypto = mx().getCrypto();
  if (!crypto) throw new Error("Encryption is not available");
  let generated: GeneratedSecretStorageKey | null = null;
  await crypto.bootstrapCrossSigning({
    authUploadDeviceSigningKeys: async (makeRequest) => {
      await makeRequest(null);
    },
  });
  await crypto.bootstrapSecretStorage({
    setupNewSecretStorage: true,
    setupNewKeyBackup: true,
    createSecretStorageKey: async () => {
      generated = await crypto.createRecoveryKeyFromPassphrase();
      provideSecretKey(generated.privateKey);
      return generated;
    },
  });
  const key = (generated as GeneratedSecretStorageKey | null)?.encodedPrivateKey;
  if (!key) throw new Error("Couldn't create a recovery key");
  return formatRecoveryKey(key);
}

/** Replaces the recovery key (keeps existing cross-signing identity and backup). */
export async function resetRecoveryKey(): Promise<string> {
  const crypto = mx().getCrypto();
  if (!crypto) throw new Error("Encryption is not available");
  let generated: GeneratedSecretStorageKey | null = null;
  await crypto.bootstrapSecretStorage({
    setupNewSecretStorage: true,
    createSecretStorageKey: async () => {
      generated = await crypto.createRecoveryKeyFromPassphrase();
      provideSecretKey(generated.privateKey);
      return generated;
    },
  });
  const key = (generated as GeneratedSecretStorageKey | null)?.encodedPrivateKey;
  if (!key) throw new Error("Couldn't create a recovery key");
  return formatRecoveryKey(key);
}

/** New device: unlock secret storage with the recovery key, trust this device, restore history. */
export async function recoverWithKey(input: string): Promise<{ restored: number }> {
  const crypto = mx().getCrypto();
  if (!crypto) throw new Error("Encryption is not available");
  let key: Uint8Array<ArrayBuffer>;
  try {
    key = decodeRecoveryKey(input.trim()) as Uint8Array<ArrayBuffer>;
  } catch {
    throw new Error("That recovery key isn't valid. Check for typos — it's 48 characters in groups of four.");
  }
  provideSecretKey(key);
  try {
    await crypto.bootstrapCrossSigning({ authUploadDeviceSigningKeys: async (make) => void (await make(null)) });
  } catch {
    throw new Error("That recovery key doesn't match this account.");
  }
  await crypto.loadSessionBackupPrivateKeyFromSecretStorage().catch(() => undefined);
  await crypto.checkKeyBackupAndEnable();
  const result = await crypto.restoreKeyBackup().catch(() => null);
  return { restored: result?.imported ?? 0 };
}

let restoring: Promise<void> | null = null;

/**
 * The key backup's key just reached this device (another of my devices shared it
 * after verifying this one, or the recovery key unlocked it): fetch the room keys,
 * so messages from before this device signed in decrypt. The SDK leaves this to
 * the app ("let clients handle it").
 */
export function restoreHistoryFromBackup(onRestored?: (count: number) => void): Promise<void> {
  restoring ??= (async () => {
    const crypto = mx().getCrypto();
    if (!crypto || !(await crypto.getSessionBackupPrivateKey().catch(() => null))) return;
    await crypto.checkKeyBackupAndEnable().catch(() => null);
    const result = await crypto.restoreKeyBackup().catch(() => null);
    if (result?.imported) onRestored?.(result.imported);
  })().finally(() => {
    restoring = null;
  });
  return restoring;
}
