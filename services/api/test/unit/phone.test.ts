import { describe, expect, it } from "vitest";
import { maskPhone, normalisePhone } from "../../src/auth/phone.js";

describe("normalisePhone", () => {
  it.each([
    ["+1 415 555 0123", "+14155550123"],
    ["+1 (415) 555-0123", "+14155550123"],
    ["  +44 7911 123456 ", "+447911123456"],
    ["0044 7911 123456", "+447911123456"],
    ["+972-54-987-6543", "+972549876543"],
    ["+49 30 901820", "+4930901820"],
  ])("normalises %s to E.164", (input, expected) => {
    expect(normalisePhone(input)).toBe(expected);
  });

  it.each(["4155550123", "+1 415", "+0 415 555 0123", "+1 415 555 0123 ext 4", "+44 1234", "phone", "+1415555012345678"])(
    "rejects %s",
    (input) => {
      expect(normalisePhone(input)).toBeNull();
    },
  );

  it("masks numbers for logs", () => {
    expect(maskPhone("+14155550123")).toBe("+1…0123");
  });
});
