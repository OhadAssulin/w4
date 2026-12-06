import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { peekTimer } from "@/components/common/peek";

describe("the undocked sidebar and title bar", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("slide back the moment the cursor leaves them", () => {
    let open = false;
    const { show, hide } = peekTimer(() => (open = true), () => (open = false), () => false);
    show();
    expect(open).toBe(true);
    hide();
    expect(open).toBe(false);
  });

  it("stay out while something opened from them is up, then slide back once it's gone", () => {
    let open = true;
    let menu = true;
    const { hide } = peekTimer(() => (open = true), () => (open = false), () => menu);
    hide();
    vi.advanceTimersByTime(1000);
    expect(open).toBe(true);
    menu = false;
    vi.advanceTimersByTime(150);
    expect(open).toBe(false);
  });

  it("stay out when the cursor comes back before a busy wait ends", () => {
    let open = true;
    let closes = 0;
    const t = peekTimer(() => (open = true), () => ((open = false), closes++), () => true);
    t.hide();
    t.show();
    vi.advanceTimersByTime(1000);
    expect(open).toBe(true);
    expect(closes).toBe(0);
  });
});
