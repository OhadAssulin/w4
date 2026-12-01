import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, createHarness, resetDatabase, type Harness } from "../helpers.js";

let h: Harness;

beforeAll(async () => {
  h = await createHarness({ config: { RATE_LIMITS: "on" } });
  await resetDatabase(h.sql);
});
afterAll(() => h.close());

describe("per-IP rate limits", () => {
  it("throttle code requests from one address, with a JSON error", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await call(h.app, "POST", "/auth/phone/start", { body: { phone: `+1415555${String(100 + i).padStart(4, "0")}` } });
      statuses.push(res.status);
      if (res.status === 429) {
        expect(res.body.error?.code).toBe("rate_limited");
        expect(res.res.headers["retry-after"]).toBeDefined();
      }
    }
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("keeps health checks unthrottled", async () => {
    for (let i = 0; i < 5; i++) expect((await call(h.app, "GET", "/health")).body).toEqual({ ok: true });
  });
});

describe("request bodies", () => {
  it("treat an empty JSON body as no body, and reject prototype poisoning", async () => {
    const empty = await h.app.inject({ method: "POST", url: "/auth/email/start", headers: { "content-type": "application/json" }, payload: "" });
    expect(empty.statusCode).toBe(400);
    expect(JSON.parse(empty.body).error.code).toBe("invalid_request");
    const poisoned = await h.app.inject({
      method: "POST",
      url: "/auth/email/start",
      headers: { "content-type": "application/json" },
      payload: '{"email":"a@b.co","__proto__":{"admin":true}}',
    });
    expect(poisoned.statusCode).toBe(400);
    const broken = await h.app.inject({ method: "POST", url: "/auth/email/start", headers: { "content-type": "application/json" }, payload: "{oops" });
    expect(JSON.parse(broken.body)).toEqual({ error: { code: "invalid_request", message: "Malformed request body." } });
  });
});
