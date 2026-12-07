import { describe, expect, it } from "vitest";
import { bestMatch, matchOrigin } from "../src";

describe("matchOrigin", () => {
  it("exact: same scheme, host and port", () => {
    expect(matchOrigin("https://github.com", "https://github.com")).toBe("exact");
    expect(matchOrigin("http://127.0.0.1:8080", "http://127.0.0.1:8080")).toBe("exact");
    expect(matchOrigin("http://127.0.0.1:8080", "http://127.0.0.1:9090")).toBeNull();
  });
  it("http logins fit https pages, never the reverse", () => {
    expect(matchOrigin("http://example.com", "https://example.com")).toBe("exact");
    expect(matchOrigin("https://example.com", "http://example.com")).toBeNull();
  });
  it("site: the same registrable domain", () => {
    expect(matchOrigin("https://login.example.com", "https://www.example.com")).toBe("site");
    expect(matchOrigin("https://accounts.example.co.uk", "https://example.co.uk")).toBe("site");
    expect(matchOrigin("https://example.com", "https://example.org")).toBeNull();
    expect(matchOrigin("https://evil-example.com", "https://example.com")).toBeNull();
  });
  it("private suffixes are separate sites", () => {
    expect(matchOrigin("https://ava.github.io", "https://eve.github.io")).toBeNull();
  });
  it("IPs, localhost and apps match exactly only", () => {
    expect(matchOrigin("http://localhost:3000", "http://localhost:4000")).toBeNull();
    expect(matchOrigin("http://10.0.0.1", "http://10.0.0.2")).toBeNull();
    expect(matchOrigin("android://hash@com.example.app/", "https://example.com")).toBeNull();
  });
  it("bestMatch prefers exact", () => {
    expect(bestMatch(["https://login.example.com", "https://www.example.com"], "https://www.example.com")).toEqual({ kind: "exact", origin: "https://www.example.com" });
    expect(bestMatch(["https://login.example.com"], "https://www.example.com")).toEqual({ kind: "site", origin: "https://login.example.com" });
    expect(bestMatch(["https://other.com"], "https://www.example.com")).toBeNull();
  });
});
