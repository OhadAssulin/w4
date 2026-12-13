// This Mac's connection to the server's push: register the device with the W4 API,
// point a Synapse pusher at the API's gateway, then keep GET /push/stream open
// (reconnecting with backoff). Each push arrives as one server-sent event.
import { sseData } from "../../shared/sse";
import { DevicePushSchema, type DevicePush } from "./policy";

export const MAC_APP_ID = "chat.w4.mac";

export interface PushSession {
  userId: string;
  deviceId: string;
  accessToken: string;
  homeserverUrl: string;
}

export interface PushClientOptions {
  apiUrl: string;
  session: PushSession;
  /** This Mac's name in the pusher list ("W4 on Maya's MacBook"). */
  deviceName: string;
  /** The brand's name, as the homeserver lists this pusher. */
  appName?: string;
  /** Electron's net.fetch in the app (system certificates and proxy); any fetch in tests. */
  fetch: typeof fetch;
  onPush: (push: DevicePush) => void;
  /** The session isn't valid any more (signed out elsewhere). */
  onSignedOut: () => void;
  log: (line: string) => void;
}

interface Registration {
  pushkey: string;
  appId: string;
  gatewayUrl: string;
}

class SignedOut extends Error {}
class DeviceGone extends Error {}

const MAX_WAIT_MS = 60_000;

export class PushClient {
  private abort: AbortController | null = null;
  private retry: NodeJS.Timeout | undefined;
  private registration: Registration | null = null;

  constructor(private readonly o: PushClientOptions) {}

  get deviceId(): string {
    return this.o.session.deviceId;
  }

  get token(): string {
    return this.o.session.accessToken;
  }

  start(): void {
    this.stop();
    const ctrl = new AbortController();
    this.abort = ctrl;
    void this.run(ctrl, 0);
  }

  stop(): void {
    clearTimeout(this.retry);
    this.abort?.abort();
    this.abort = null;
  }

  /** Stops, and tells the API to forget this device (best effort: the token may already be gone). */
  async forget(): Promise<void> {
    this.stop();
    await this.request(`${this.o.apiUrl}/push/devices/mac/${encodeURIComponent(this.deviceId)}`, { method: "DELETE" }).catch(() => undefined);
  }

  private request(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    return this.o.fetch(url, {
      ...init,
      headers: { authorization: `Bearer ${this.o.session.accessToken}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
      ...(signal ? { signal } : {}),
    });
  }

  /** The API's device record, then the homeserver's pusher that sends to it. */
  private async register(signal: AbortSignal): Promise<Registration> {
    const res = await this.request(`${this.o.apiUrl}/push/devices/mac`, { method: "PUT", body: JSON.stringify({ deviceId: this.deviceId, name: this.o.deviceName }) }, signal);
    if (res.status === 401) throw new SignedOut();
    if (!res.ok) throw new Error(`push register ${res.status}`);
    const reg = (await res.json()) as Registration;
    const pusher = {
      kind: "http",
      app_id: reg.appId || MAC_APP_ID,
      pushkey: reg.pushkey,
      app_display_name: this.o.appName ?? "W4",
      device_display_name: this.o.deviceName,
      lang: "en",
      data: { url: reg.gatewayUrl },
    };
    const set = await this.request(`${this.o.session.homeserverUrl}/_matrix/client/v3/pushers/set`, { method: "POST", body: JSON.stringify(pusher) }, signal);
    if (set.status === 401) throw new SignedOut();
    if (!set.ok) throw new Error(`pusher ${set.status} ${(await set.text()).slice(0, 200)}`);
    this.o.log(`[push] registered ${this.o.session.userId} (${this.deviceId}) with ${reg.gatewayUrl}`);
    return reg;
  }

  private async run(ctrl: AbortController, attempt: number): Promise<void> {
    try {
      this.registration ??= await this.register(ctrl.signal);
      const res = await this.request(`${this.o.apiUrl}/push/stream?deviceId=${encodeURIComponent(this.deviceId)}`, { headers: { accept: "text/event-stream" } }, ctrl.signal);
      if (res.status === 401) throw new SignedOut();
      if (res.status === 404) throw new DeviceGone();
      if (!res.ok || !res.body) throw new Error(`push stream ${res.status}`);
      this.o.log("[push] stream open");
      attempt = 0;
      await this.read(res.body, ctrl);
      throw new Error("push stream ended");
    } catch (err) {
      if (ctrl.signal.aborted) return;
      if (err instanceof SignedOut) {
        this.o.log("[push] signed out: stopping");
        this.stop();
        return this.o.onSignedOut();
      }
      if (err instanceof DeviceGone) this.registration = null;
      const wait = Math.min(MAX_WAIT_MS, 2_000 * 2 ** attempt);
      this.o.log(`[push] ${(err as Error).message}; again in ${Math.round(wait / 1000)} s`);
      this.retry = setTimeout(() => void this.run(ctrl, attempt + 1), wait);
    }
  }

  private async read(body: ReadableStream<Uint8Array>, ctrl: AbortController): Promise<void> {
    const reader = body.getReader();
    const cancel = () => void reader.cancel().catch(() => undefined);
    ctrl.signal.addEventListener("abort", cancel, { once: true });
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done || ctrl.signal.aborted) return;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) >= 0) {
          const data = sseData(buffer.slice(0, idx));
          buffer = buffer.slice(idx + 2);
          if (data) this.deliver(data);
        }
      }
    } finally {
      ctrl.signal.removeEventListener("abort", cancel);
    }
  }

  private deliver(data: string): void {
    let push: DevicePush;
    try {
      push = DevicePushSchema.parse(JSON.parse(data));
    } catch {
      return this.o.log("[push] ignored a malformed push");
    }
    this.o.onPush(push);
  }
}
