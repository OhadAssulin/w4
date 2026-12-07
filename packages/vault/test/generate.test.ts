import { describe, expect, it } from "vitest";
import { strongPassword } from "../src";

describe("strongPassword", () => {
  it("is 20 characters with lower, upper, digit and symbol, no look-alikes", () => {
    for (let i = 0; i < 50; i++) {
      const pw = strongPassword();
      expect(pw).toHaveLength(20);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[2-9]/);
      expect(pw).toMatch(/[-_.!@#$%*?]/);
      expect(pw).not.toMatch(/[lIO01]/);
    }
  });
  it("honours maxlength and minlength", () => {
    expect(strongPassword({ maxLength: 12 })).toHaveLength(12);
    expect(strongPassword({ minLength: 32 })).toHaveLength(32);
  });
  it("honours a pattern, dropping symbols if it must", () => {
    const pw = strongPassword({ pattern: "[A-Za-z0-9]{8,30}" });
    expect(pw).toMatch(/^[A-Za-z0-9]{8,30}$/);
    expect(strongPassword({ pattern: "\\d{6}", maxLength: 6 })).toMatch(/^\d{6}$/);
  });
  it("differs every time", () => {
    expect(new Set(Array.from({ length: 20 }, () => strongPassword())).size).toBe(20);
  });
});
