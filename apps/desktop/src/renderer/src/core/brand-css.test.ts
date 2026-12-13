import { describe, expect, it } from "vitest";
import { brandCss } from "./brand-css";

describe("brand colours", () => {
  it("leave the themes alone without an accent", () => {
    expect(brandCss({ accent: null, accentDark: null })).toBe("");
  });

  it("lay the accent over every theme, and a lighter one over Dark", () => {
    const css = brandCss({ accent: "#0f766e", accentDark: null });
    expect(css).toContain("html[data-theme] {\n  --w4-accent: #0f766e;");
    expect(css).toContain(`html[data-theme="new"] {\n  --w4-bubble-out: #0f766e;`);
    expect(css).toContain(`html[data-theme="dark"] {\n  --w4-accent: color-mix(in srgb, #0f766e 60%, white);`);
    // Dark comes after the light block, so it wins on equal specificity.
    expect(css.indexOf(`[data-theme="dark"]`)).toBeGreaterThan(css.indexOf("html[data-theme] {"));
  });

  it("use the dark accent as given", () => {
    const css = brandCss({ accent: null, accentDark: "#5eead4" });
    expect(css).not.toContain("html[data-theme] {");
    expect(css).toContain("--w4-accent: #5eead4;");
    expect(css).toContain("--w4-logo-ring: #5eead4;");
  });
});
