import { describe, expect, it } from "vitest";
import { chromeUserAgent } from "./user-agent";

describe("chromeUserAgent", () => {
  it("is Chrome's reduced user agent: major version only, no Electron or app name", () => {
    expect(chromeUserAgent("156.0.8078.109", "darwin")).toBe(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36",
    );
  });
  it("has Chrome's OS token for each platform", () => {
    expect(chromeUserAgent("156.0.1.2", "win32")).toContain("(Windows NT 10.0; Win64; x64)");
    expect(chromeUserAgent("156.0.1.2", "linux")).toContain("(X11; Linux x86_64)");
    expect(chromeUserAgent("156.0.1.2", "freebsd")).toContain("(X11; Linux x86_64)");
  });
  it("defaults to the Chromium W4 runs on", () => {
    const ua = chromeUserAgent();
    expect(ua).not.toMatch(/Electron|W4/);
    expect(ua).toMatch(/ Chrome\/\d+\.0\.0\.0 Safari\/537\.36$/);
  });
});
