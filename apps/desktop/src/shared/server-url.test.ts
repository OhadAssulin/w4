import { describe, expect, it } from "vitest";
import { normalizeServerUrl, serverLabel } from "./server-url";

describe("normalizeServerUrl", () => {
  it("defaults LAN addresses to http on the Web4 port", () => {
    expect(normalizeServerUrl("192.168.1.20")).toBe("http://192.168.1.20:8080");
    expect(normalizeServerUrl(" 192.168.1.20:9000/ ")).toBe("http://192.168.1.20:9000");
    expect(normalizeServerUrl("my-mac.local")).toBe("http://my-mac.local:8080");
    expect(normalizeServerUrl("localhost")).toBe("http://localhost:8080");
  });

  it("defaults domains to https", () => {
    expect(normalizeServerUrl("w4.example.com")).toBe("https://w4.example.com");
    expect(normalizeServerUrl("http://w4.example.com:8080")).toBe("http://w4.example.com:8080");
  });

  it("rejects anything that isn't a bare http(s) origin", () => {
    for (const bad of ["", "   ", "ftp://x.com", "file:///etc/passwd", "http://a b", "x.com/path", "http://u:p@x.com", "javascript:alert(1)"]) {
      expect(normalizeServerUrl(bad)).toBeNull();
    }
  });

  it("labels without the scheme", () => {
    expect(serverLabel("http://192.168.1.20:8080")).toBe("192.168.1.20:8080");
  });
});
