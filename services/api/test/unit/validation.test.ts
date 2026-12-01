import { describe, expect, it } from "vitest";
import { renderSignInEmail } from "../../src/auth/email-template.js";
import { normaliseEmail } from "../../src/auth/email.js";
import { loadConfig } from "../../src/config.js";
import { handleProblem } from "../../src/profiles/handles.js";
import { endpointProblem } from "../../src/registry/validation.js";
import { maskedPath } from "../../src/http/logging.js";
import { SECRETS } from "../helpers.js";

describe("endpointProblem", () => {
  it("allows public https endpoints", () => {
    expect(endpointProblem("https://agents.example.com/hook", true)).toBeNull();
  });
  it.each(["http://agents.example.com/hook", "https://localhost/hook", "https://10.1.2.3/x", "https://169.254.169.254/latest",
    "https://192.168.1.10", "https://[::1]/x", "https://[fd00::1]/x", "https://user:pw@example.com", "ftp://example.com", "nope"])(
    "rejects %s in production",
    (url) => expect(endpointProblem(url, true)).not.toBeNull(),
  );
  it("allows http and localhost in development", () => {
    expect(endpointProblem("http://localhost:9000/hook", false)).toBeNull();
  });
});

describe("handles", () => {
  it.each(["maya", "maya.cohen", "noa_22"])("accepts %s", (h) => expect(handleProblem(h)).toBeNull());
  it.each(["admin", "support", "web4", "scout", "quantumanalyst", "agent_smith", "w4.team", ".maya", "maya.", "ma..ya", "ad_min"])(
    "rejects %s",
    (h) => expect(handleProblem(h)).not.toBeNull(),
  );
});

describe("emails", () => {
  it("normalises and validates", () => {
    expect(normaliseEmail("  Maya@Example.COM ")).toBe("maya@example.com");
    expect(normaliseEmail("not-an-email")).toBeNull();
    expect(normaliseEmail(`${"a".repeat(250)}@b.co`)).toBeNull();
  });

  it("renders the code and links, escaping the link", () => {
    const mail = renderSignInEmail({ code: "042137", magicLink: "https://api.test/auth/magic?code=a&b", deepLink: "w4://auth?code=abc", expiresMinutes: 10 });
    expect(mail.subject).toContain("042137");
    expect(mail.html).toContain("042137");
    expect(mail.html).toContain("https://api.test/auth/magic?code=a&amp;b");
    expect(mail.html).toContain("#6b5590");
    expect(mail.text).toContain("w4://auth?code=abc");
  });
});

describe("config", () => {
  const base = { DATABASE_URL: "postgres://u:p@localhost/db", HOMESERVER_URL: "http://hs", SERVER_NAME: "w4.test", API_URL: "http://api", ...SECRETS };

  it("refuses the console SMS driver in production", () => {
    expect(() => loadConfig({ ...base, NODE_ENV: "production", SMS_DRIVER: "console" })).toThrow(/not allowed in production/);
    expect(loadConfig({ ...base, NODE_ENV: "production" }).sms.driver).toBe("none");
  });

  it("enables providers only when their settings exist", () => {
    const config = loadConfig({ ...base, GOOGLE_CLIENT_ID: "id" });
    expect(config.google).toBeNull();
    expect(config.apple).toBeNull();
    expect(config.smtp).toBeNull();
    expect(loadConfig({ ...base, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" }).google).not.toBeNull();
  });

  it("rejects weak secrets", () => {
    expect(() => loadConfig({ ...base, JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
  });
});

describe("log masking", () => {
  it("drops query strings and long opaque path segments", () => {
    expect(maskedPath("/invites/AvkB1anPEzmotpA3qvU0uA/redeemx?x=1")).toBe("/invites/:redacted/redeemx");
    expect(maskedPath("/profiles/@u:w4.local")).toBe("/profiles/:redacted");
  });
});
