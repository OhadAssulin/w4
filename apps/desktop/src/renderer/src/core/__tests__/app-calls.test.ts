import { describe, expect, it, vi } from "vitest";
import { AppCallRegistry, AppCallTimeout, newCallId } from "../app-calls";

const result = (callId: string, appEventId = "$app") => ({ appEventId, callId, result: { content: [], structuredContent: { ok: callId } } });

describe("AppCallRegistry", () => {
  it("resolves the matching call", async () => {
    const reg = new AppCallRegistry(1000);
    const p = reg.wait("c1", "$app");
    expect(reg.handleResult(result("other"))).toBe(false);
    expect(reg.handleResult(result("c1"))).toBe(true);
    await expect(p).resolves.toMatchObject({ structuredContent: { ok: "c1" } });
    expect(reg.size).toBe(0);
  });
  it("ignores results for a different app instance", () => {
    const reg = new AppCallRegistry(1000);
    void reg.wait("c1", "$app").catch(() => undefined);
    expect(reg.handleResult(result("c1", "$other"))).toBe(false);
    reg.fail("c1", new Error("x"));
  });
  it("accepts results that arrive before the waiter", async () => {
    const reg = new AppCallRegistry(1000);
    reg.handleResult(result("early"));
    await expect(reg.wait("early", "$app")).resolves.toMatchObject({ structuredContent: { ok: "early" } });
  });
  it("times out with a friendly error", async () => {
    vi.useFakeTimers();
    const reg = new AppCallRegistry(30_000);
    const p = reg.wait("slow", "$app");
    vi.advanceTimersByTime(30_001);
    await expect(p).rejects.toBeInstanceOf(AppCallTimeout);
    vi.useRealTimers();
  });
  it("creates unique call ids", () => {
    expect(newCallId()).not.toBe(newCallId());
  });
});
