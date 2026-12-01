import { EventStatus } from "matrix-js-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rooms: { events: { status: EventStatus | null }[] }[] = [];
vi.mock("@/core/matrix/client", () => ({
  maybeMx: () => ({
    getRooms: () => rooms.map((r) => ({ getLiveTimeline: () => ({ getEvents: () => r.events }) })),
  }),
}));

const { flushPendingSends, pendingSendCount } = await import("@/core/matrix/pending");

describe("pending sends", () => {
  beforeEach(() => {
    rooms.length = 0;
  });

  it("counts only events still being encrypted, queued or sent", () => {
    rooms.push({ events: [{ status: null }, { status: EventStatus.ENCRYPTING }, { status: EventStatus.NOT_SENT }] });
    rooms.push({ events: [{ status: EventStatus.SENDING }, { status: EventStatus.QUEUED }, { status: EventStatus.SENT }] });
    expect(pendingSendCount()).toBe(3);
  });

  it("flush resolves once everything is sent", async () => {
    const ev = { status: EventStatus.SENDING as EventStatus | null };
    rooms.push({ events: [ev] });
    setTimeout(() => (ev.status = null), 150);
    expect(await flushPendingSends(5_000)).toBe(0);
  });

  it("flush gives up after the timeout and reports what's left", async () => {
    rooms.push({ events: [{ status: EventStatus.ENCRYPTING }] });
    expect(await flushPendingSends(50)).toBe(1);
  });
});
