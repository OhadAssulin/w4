import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_BRAND } from "@w4/events";
import { call, createHarness, resetDatabase, type Harness } from "../helpers.js";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

describe("GET /branding", () => {
  let plain: Harness;
  let branded: Harness;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "w4-brand-"));
    await writeFile(join(dir, "brand.json"), JSON.stringify({ name: "Acme", accent: "#0f766e" }));
    await writeFile(join(dir, "icon.png"), PNG);
    plain = await createHarness();
    branded = await createHarness({ config: { W4_BRAND_DIR: dir } });
    await resetDatabase(plain.sql);
  });
  afterAll(async () => {
    await plain.close();
    await branded.close();
    await rm(dir, { recursive: true, force: true });
  });

  it("is the W4 brand without a brand folder, and needs no sign-in", async () => {
    const res = await call(plain.app, "GET", "/branding");
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT_BRAND);
    expect((await call(plain.app, "GET", "/branding/icon")).status).toBe(404);
  });

  it("serves the folder's brand and its images", async () => {
    expect((await call(branded.app, "GET", "/branding")).body).toMatchObject({ name: "Acme", accent: "#0f766e" });
    const icon = await branded.app.inject({ method: "GET", url: "/branding/icon" });
    expect(icon.statusCode).toBe(200);
    expect(icon.headers["content-type"]).toBe("image/png");
    expect(icon.headers["content-security-policy"]).toContain("sandbox");
    expect(icon.rawPayload.equals(PNG)).toBe(true);
    expect((await call(branded.app, "GET", "/branding/../config")).status).toBe(404);
  });

  it("names the sign-in email after the brand", async () => {
    await call(branded.app, "POST", "/auth/email/start", { body: { email: "brand@example.com" } });
    const mail = branded.mailbox.last("brand@example.com");
    expect(mail.subject).toMatch(/is your Acme sign-in code$/);
    expect(mail.from).toBe("Acme <hello@w4.local>");
    expect(mail.html).toContain("http://api.test/branding/icon");
  });
});
