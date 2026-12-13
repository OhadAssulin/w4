import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BRAND, brandInitials } from "@w4/events";
import { createBrandSource } from "../../src/branding/source.js";
import { renderMagicLinkPage, renderSignInEmail } from "../../src/auth/email-template.js";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`;
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

let dir: string;
let warnings: string[];
const source = () => createBrandSource(dir, (m) => warnings.push(m));

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "w4-brand-"));
  warnings = [];
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("the brand folder", () => {
  it("is the W4 brand when it's missing or empty", async () => {
    expect((await createBrandSource(join(dir, "nope")).get()).info).toEqual(DEFAULT_BRAND);
    expect((await source().get()).info).toEqual(DEFAULT_BRAND);
  });

  it("reads the name, colours and images", async () => {
    await writeFile(join(dir, "brand.json"), JSON.stringify({ name: "Acme", accent: "#0F766E", accentDark: "nope", tagline: "Hi" }));
    await writeFile(join(dir, "logo.svg"), SVG);
    await writeFile(join(dir, "logo-dark.svg"), SVG);
    await writeFile(join(dir, "icon.png"), PNG);
    const { info, assets } = await source().get();
    expect(info).toMatchObject({ name: "Acme", fullName: "Acme", tagline: "Hi", accent: "#0f766e", accentDark: null });
    expect(info.logo).toBe(`data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}`);
    expect(info.logoDark?.startsWith("data:image/svg+xml;base64,")).toBe(true);
    expect(info.icon?.startsWith("data:image/png;base64,")).toBe(true);
    expect(assets.icon?.data.equals(PNG)).toBe(true);
  });

  it("drops W4's tagline for another brand, and keeps it for W4", async () => {
    await writeFile(join(dir, "brand.json"), JSON.stringify({ name: "Acme" }));
    expect((await source().get()).info.tagline).toBeNull();
    await writeFile(join(dir, "brand.json"), JSON.stringify({ accent: "#123456" }));
    expect((await source().get()).info).toMatchObject({ name: "W4", tagline: DEFAULT_BRAND.tagline, fullName: DEFAULT_BRAND.fullName });
  });

  it("only takes a raster icon, and ignores broken JSON", async () => {
    await writeFile(join(dir, "brand.json"), "{ not json");
    await writeFile(join(dir, "icon.svg"), SVG);
    const { info } = await source().get();
    expect(info).toEqual(DEFAULT_BRAND);
    expect(warnings.some((w) => w.includes("brand.json"))).toBe(true);
  });

  it("skips images over the size limit", async () => {
    await writeFile(join(dir, "logo.png"), Buffer.alloc(600 * 1024));
    expect((await source().get()).info.logo).toBeNull();
    expect(warnings.some((w) => w.includes("limit"))).toBe(true);
  });
});

describe("brand initials", () => {
  it("take two words' first letters, or a single word's first two", () => {
    expect(brandInitials("Blue Sky")).toBe("BS");
    expect(brandInitials("acme")).toBe("AC");
    expect(brandInitials("W4")).toBe("W4");
  });
});

describe("the sign-in email", () => {
  const input = { code: "123456", magicLink: "https://api.test/auth/magic?code=x", deepLink: "w4://auth?code=x", expiresMinutes: 10 };

  it("is W4's by default", () => {
    const mail = renderSignInEmail(input);
    expect(mail.subject).toBe("123456 is your W4 sign-in code");
    expect(mail.text).toContain("Enter it in W4");
  });

  it("carries the brand's name, colour and icon", () => {
    const mail = renderSignInEmail(input, { name: "Acme", accent: "#0f766e", iconUrl: "https://api.test/branding/icon" });
    expect(mail.subject).toBe("123456 is your Acme sign-in code");
    expect(mail.html).toContain("Open Acme and sign in");
    expect(mail.html).toContain("#0f766e");
    expect(mail.html).toContain(`src="https://api.test/branding/icon"`);
    expect(mail.html).not.toMatch(/\bW4\b/);
    expect(mail.text).not.toMatch(/\bW4\b/);
    expect(renderMagicLinkPage("w4://auth?code=x", { name: "Acme", accent: null, iconUrl: null })).toContain("Opening Acme…");
  });
});
