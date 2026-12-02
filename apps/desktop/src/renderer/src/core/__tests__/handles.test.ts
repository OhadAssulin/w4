import { describe, expect, it } from "vitest";
import { handleFromEmail, nameFromEmail } from "../handle-text";

describe("suggestions from an email address", () => {
  it("turns the local part into a name", () => {
    expect(nameFromEmail("ohad.assulin@example.com")).toBe("Ohad Assulin");
    expect(nameFromEmail("maya_roth+w4@example.com")).toBe("Maya Roth");
    expect(nameFromEmail("j2@example.com")).toBe("J2");
    expect(nameFromEmail("123@example.com")).toBe("");
    expect(nameFromEmail(null)).toBe("");
  });

  it("turns the local part into a handle", () => {
    expect(handleFromEmail("ohad.assulin@example.com")).toBe("ohad.assulin");
    expect(handleFromEmail("Maya-Roth+w4@example.com")).toBe("maya.roth");
    expect(handleFromEmail("al@example.com")).toBe("");
    expect(handleFromEmail(undefined)).toBe("");
  });
});
