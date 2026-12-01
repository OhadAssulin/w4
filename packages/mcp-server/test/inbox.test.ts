import { describe, expect, it } from "vitest";
import { Inbox } from "../src/inbox.js";

const joined = (roomId: string) => ({ kind: "joined" as const, roomId, roomName: roomId, ts: 0 });

describe("Inbox", () => {
  it("returns queued items immediately", async () => {
    const inbox = new Inbox();
    inbox.push(joined("!a"));
    expect(await inbox.take(5_000)).toHaveLength(1);
    expect(inbox.size).toBe(0);
  });

  it("long-polls until an item arrives", async () => {
    const inbox = new Inbox();
    const started = Date.now();
    setTimeout(() => inbox.push(joined("!b")), 50);
    const items = await inbox.take(5_000);
    expect(items[0]?.roomId).toBe("!b");
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("times out with an empty list", async () => {
    expect(await new Inbox().take(20)).toEqual([]);
  });

  it("caps the batch size and keeps the rest", async () => {
    const inbox = new Inbox();
    for (let i = 0; i < 5; i++) inbox.push(joined(`!${i}`));
    expect(await inbox.take(0, 2)).toHaveLength(2);
    expect(inbox.size).toBe(3);
  });
});
