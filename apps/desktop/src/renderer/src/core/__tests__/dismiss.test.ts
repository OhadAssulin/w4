import { describe, expect, it } from "vitest";
import { AWAY_PX, awayWatcher, distanceTo } from "@/components/common/dismiss";

const menu = { left: 100, top: 100, right: 300, bottom: 400 };

describe("menus close when the cursor goes about 1 cm away", () => {
  it("measures from the menu's edges (0 inside)", () => {
    expect(distanceTo(menu, 200, 200)).toBe(0);
    expect(distanceTo(menu, 300 + AWAY_PX, 200)).toBe(AWAY_PX);
    expect(distanceTo(menu, 330, 440)).toBe(50);
  });

  it("closes once the cursor, having been near, is more than 1 cm out", () => {
    const gone = awayWatcher(true);
    expect(gone(0)).toBe(false);
    expect(gone(AWAY_PX)).toBe(false);
    expect(gone(AWAY_PX + 1)).toBe(true);
  });

  it("waits for a cursor that started far (a menu opened from the keyboard) to come near first", () => {
    const gone = awayWatcher(false);
    expect(gone(400)).toBe(false);
    expect(gone(10)).toBe(false);
    expect(gone(200)).toBe(true);
  });
});
