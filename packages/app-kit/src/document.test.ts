import { describe, expect, it } from "vitest";
import { W4_APP_CSS, W4_APP_RUNTIME, buildAppDocument, buildCsp, minifyCss, sanitizeOrigins, scriptSafeJson } from "./index.js";

describe("buildCsp", () => {
  it("blocks the network by default", () => {
    const csp = buildCsp();
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("img-src data: blob:");
    expect(csp).not.toMatch(/https?:/);
  });

  it("allows only well-formed https origins", () => {
    const csp = buildCsp({
      connectDomains: ["https://api.example.com", "http://insecure.test", "https://x.com; script-src *", "*"],
      resourceDomains: ["https://*.cdn.example.com"],
    });
    expect(csp).toContain("connect-src https://api.example.com");
    expect(csp).toContain("img-src data: blob: https://*.cdn.example.com");
    expect(csp).not.toContain("insecure.test");
    expect(csp).not.toContain("script-src *");
    expect(sanitizeOrigins(["https://ok.io:8443", "javascript:alert(1)"])).toEqual(["https://ok.io:8443"]);
  });
});

describe("buildAppDocument", () => {
  const doc = buildAppDocument({ title: "Test <app>", html: "<main class=\"app\">hi</main>", state: { a: 1 } });

  it("wraps body html with CSP, styles, runtime and state", () => {
    expect(doc.startsWith("<!doctype html>")).toBe(true);
    expect(doc).toContain('http-equiv="Content-Security-Policy"');
    expect(doc).toContain("connect-src 'none'");
    expect(doc).toContain('<style id="w4-kit">');
    expect(doc).toContain("window.__W4_BOOT__=");
    expect(doc).toContain("<title>Test &lt;app&gt;</title>");
    expect(doc.indexOf("w4-kit")).toBeLessThan(doc.indexOf('<main class="app">'));
  });

  it("keeps hostile state from closing the script element", () => {
    const evil = buildAppDocument({ title: "x", html: "", state: { s: "</script><script>alert(1)</script>", t: " " } });
    const boot = evil.slice(evil.indexOf("window.__W4_BOOT__="), evil.indexOf("</script>", evil.indexOf("window.__W4_BOOT__=")));
    expect(boot).not.toContain("</script");
    expect(scriptSafeJson({ s: "<&>" })).toBe('{"s":"\\u003c\\u0026\\u003e"}');
    expect(JSON.parse(scriptSafeJson({ s: "</script>" }))).toEqual({ s: "</script>" });
  });

  it("injects the kit into a full document's head", () => {
    const full = buildAppDocument({ title: "x", html: "<!doctype html><html><head><title>Mine</title></head><body>b</body></html>" });
    expect(full.match(/<head>/g)).toHaveLength(1);
    expect(full.indexOf("Content-Security-Policy")).toBeLessThan(full.indexOf("<title>Mine</title>"));
    const noHead = buildAppDocument({ title: "x", html: "<html><body>b</body></html>" });
    expect(noHead).toContain("<html>\n<head>");
  });
});

describe("kit assets", () => {
  it("runtime is valid JavaScript", () => {
    expect(() => new Function(W4_APP_RUNTIME)).not.toThrow();
  });

  it("stylesheet stays small and minifies safely", () => {
    const css = minifyCss(W4_APP_CSS);
    expect(css.length).toBeLessThan(14 * 1024);
    expect(css).not.toMatch(/\/\*/);
    // A space before a pseudo-class would be lost by the minifier and change meaning.
    expect(W4_APP_CSS).not.toMatch(/[\w\])] :[a-z]/);
    expect(css.split("{").length).toBe(css.split("}").length);
  });
});
