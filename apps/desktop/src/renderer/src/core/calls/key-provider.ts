// Feeds MatrixRTC media keys into LiveKit's end-to-end encryption.
// Each participant has its own key, shared over encrypted Matrix to-device
// messages by matrix-js-sdk; LiveKit encrypts/decrypts frames with them.
// (Same scheme as Element Call; implemented here against livekit-client.)
import { BaseKeyProvider, createKeyMaterialFromBuffer } from "livekit-client";

export class MatrixKeyProvider extends BaseKeyProvider {
  constructor() {
    super({ ratchetWindowSize: 10, keyringSize: 256 });
  }

  /** `identity` is the participant's LiveKit identity ("<user id>:<device id>"). */
  async setKey(key: Uint8Array, keyIndex: number, identity: string): Promise<void> {
    const material = await createKeyMaterialFromBuffer(key.slice().buffer);
    this.onSetEncryptionKey(material, identity, keyIndex);
  }
}
