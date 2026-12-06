import { describe, expect, it } from "vitest";
import { asContact } from "../contact-address";

describe("finding people by email or phone", () => {
  it("recognises an email address or a phone number with its country code", () => {
    expect(asContact("  Dana@Example.COM ")).toEqual({ address: "dana@example.com", medium: "email" });
    expect(asContact("+1 (415) 555-0100")).toEqual({ address: "14155550100", medium: "msisdn" });
    expect(asContact("972-54-555-0100")).toEqual({ address: "972545550100", medium: "msisdn" });
    expect(asContact("dana")).toBeNull();
    expect(asContact("@dana")).toBeNull();
    expect(asContact("12345")).toBeNull();
  });
});
