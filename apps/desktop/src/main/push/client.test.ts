import { afterEach, describe, expect, it, vi } from "vitest";
import { PushClient } from "./client";
import type { DevicePush } from "./policy";

const session = { userId: "@maya:w4.local", deviceId: "DEV1", accessToken: "syt_token", homeserverUrl: "http://hs.test" };
const pushJson: DevicePush = {
  eventId: "$e",
  roomId: "!r:w4.local",
  type: "m.room.encrypted",
  sender: "@ben:w4.local",
  senderName: "Ben",
  roomName: null,
  unread: 1,
  highlight: false,
  body: null,
  invite: false,
};

/** A stream that sends these SSE chunks, then stays open until aborted. */
function sse(chunks: string[], signal?: AbortSignal): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      for (const c of chunks) ctrl.enqueue(enc.encode(c));
      signal?.addEventListener("abort", () => ctrl.error(new Error("aborted")));
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

afterEach(() => vi.useRealTimers());

describe("PushClient", () => {
  it("registers the device, sets the pusher, then relays pushes from the stream", async () => {
    const calls: { url: string; method: string; body?: unknown; auth?: string }[] = [];
    const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
      const headers = init.headers as Record<string, string>;
      calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined, auth: headers.authorization });
      if (url.endsWith("/push/devices/mac")) return Response.json({ pushkey: "PK", appId: "chat.w4.mac", gatewayUrl: "http://gw.test/_matrix/push/v1/notify" });
      if (url.endsWith("/pushers/set")) return Response.json({});
      return sse([": connected\n\n", `data: ${JSON.stringify(pushJson).slice(0, 20)}`, `${JSON.stringify(pushJson).slice(20)}\n\n`, "data: {not json}\n\n"], init.signal ?? undefined);
    });
    const got: DevicePush[] = [];
    const logs: string[] = [];
    const client = new PushClient({ apiUrl: "http://api.test", session, deviceName: "W4 on Mac", fetch: fetch as never, onPush: (p) => got.push(p), onSignedOut: () => {}, log: (l) => logs.push(l) });
    client.start();
    await vi.waitFor(() => expect(got).toHaveLength(1));
    expect(got[0]).toEqual(pushJson);
    expect(calls[0]).toMatchObject({ url: "http://api.test/push/devices/mac", method: "PUT", body: { deviceId: "DEV1", name: "W4 on Mac" }, auth: "Bearer syt_token" });
    expect(calls[1]).toMatchObject({
      url: "http://hs.test/_matrix/client/v3/pushers/set",
      method: "POST",
      body: { kind: "http", app_id: "chat.w4.mac", pushkey: "PK", data: { url: "http://gw.test/_matrix/push/v1/notify" } },
    });
    expect(calls[2]!.url).toBe("http://api.test/push/stream?deviceId=DEV1");
    await vi.waitFor(() => expect(logs).toContain("[push] ignored a malformed push"));
    client.stop();
  });

  it("stops and reports a signed-out session", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 401 }));
    const signedOut = vi.fn();
    const client = new PushClient({ apiUrl: "http://api.test", session, deviceName: "Mac", fetch: fetch as never, onPush: () => {}, onSignedOut: signedOut, log: () => {} });
    client.start();
    await vi.waitFor(() => expect(signedOut).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("registers again when the server forgot the device, and backs off between tries", async () => {
    vi.useFakeTimers();
    let streams = 0;
    const urls: string[] = [];
    const fetch = vi.fn(async (url: string) => {
      urls.push(url);
      if (url.endsWith("/push/devices/mac")) return Response.json({ pushkey: "PK", appId: "chat.w4.mac", gatewayUrl: "http://gw" });
      if (url.endsWith("/pushers/set")) return Response.json({});
      return ++streams === 1 ? new Response("{}", { status: 404 }) : sse([": ok\n\n"]);
    });
    const client = new PushClient({ apiUrl: "http://api.test", session, deviceName: "Mac", fetch: fetch as never, onPush: () => {}, onSignedOut: () => {}, log: () => {} });
    client.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(urls.filter((u) => u.endsWith("/push/devices/mac"))).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2_100);
    expect(urls.filter((u) => u.endsWith("/push/devices/mac"))).toHaveLength(2);
    expect(streams).toBe(2);
    client.stop();
  });

  it("forgets the device on sign-out", async () => {
    const fetch = vi.fn(async () => Response.json({ removed: true }));
    const client = new PushClient({ apiUrl: "http://api.test", session, deviceName: "Mac", fetch: fetch as never, onPush: () => {}, onSignedOut: () => {}, log: () => {} });
    await client.forget();
    expect(fetch).toHaveBeenCalledWith("http://api.test/push/devices/mac/DEV1", expect.objectContaining({ method: "DELETE" }));
  });
});
