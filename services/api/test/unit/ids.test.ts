import { describe, expect, it } from "vitest";
import { RoomId, UserId } from "../../src/social/ids.js";

describe("RoomId", () => {
  it("accepts classic and room version 12 ids", () => {
    expect(RoomId.safeParse("!abcDEF:w4.local").success).toBe(true);
    expect(RoomId.safeParse("!aJGuBTESHPUnLurxeyRWd11LlO3-kHDqwnQcVHi2qH4").success).toBe(true);
  });
  it("rejects junk", () => {
    for (const bad of ["abc", "!", "!short", "!has space:x", "@user:w4.local", "!a b"]) {
      expect(RoomId.safeParse(bad).success).toBe(false);
    }
  });
});

describe("UserId", () => {
  it("requires @localpart:server", () => {
    expect(UserId.safeParse("@maya:w4.local").success).toBe(true);
    expect(UserId.safeParse("maya").success).toBe(false);
  });
});
