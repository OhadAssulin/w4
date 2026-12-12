// In-process fan-out of pushes to the devices' open streams, keyed by device.
// Single-instance like the social EventBus (social/events.ts).
import type { DevicePush } from "./gateway.js";

type Listener = (push: DevicePush) => void;

export class PushBus {
  readonly #listeners = new Map<string, Set<Listener>>();

  subscribe(deviceKey: string, listener: Listener): () => void {
    let set = this.#listeners.get(deviceKey);
    if (!set) this.#listeners.set(deviceKey, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.#listeners.delete(deviceKey);
    };
  }

  /** Returns how many streams got it. */
  publish(deviceKey: string, push: DevicePush): number {
    const set = this.#listeners.get(deviceKey);
    for (const listener of set ?? []) {
      try {
        listener(push);
      } catch {
        // A broken stream must not affect the others.
      }
    }
    return set?.size ?? 0;
  }

  streamCount(deviceKey: string): number {
    return this.#listeners.get(deviceKey)?.size ?? 0;
  }
}
