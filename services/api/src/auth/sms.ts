// SMS delivery for phone sign-in.
//  - console: dev only, prints the code to the API log and keeps the last code
//    per number in memory (for the local smoke test).
//  - twilio:  Twilio Verify. Twilio generates, sends and checks the code.
import type { Config } from "../config.js";
import { maskPhone } from "./phone.js";

export interface LocalSms {
  kind: "local";
  name: "console";
  deliver(to: string, code: string): Promise<void>;
  /** Last code sent to a number (dev hook). */
  latest(to: string): { code: string; sentAt: string } | null;
}

export interface VerifySms {
  kind: "verify";
  name: "twilio";
  start(to: string): Promise<void>;
  check(to: string, code: string): Promise<boolean>;
}

export type SmsChannel = LocalSms | VerifySms;

export function createConsoleSms(print: (line: string) => void): LocalSms {
  const outbox = new Map<string, { code: string; sentAt: string }>();
  return {
    kind: "local",
    name: "console",
    async deliver(to, code) {
      outbox.set(to, { code, sentAt: new Date().toISOString() });
      if (outbox.size > 1000) outbox.delete(outbox.keys().next().value as string);
      print(`[sms] to ${maskPhone(to)} code ${code}`);
    },
    latest: (to) => outbox.get(to) ?? null,
  };
}

type TwilioConfig = Extract<Config["sms"], { driver: "twilio" }>;

export function createTwilioVerify(cfg: TwilioConfig, fetchImpl: typeof fetch = fetch): VerifySms {
  const base = `https://verify.twilio.com/v2/Services/${encodeURIComponent(cfg.serviceSid)}`;
  const auth = `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString("base64")}`;
  const post = (path: string, form: Record<string, string>) =>
    fetchImpl(`${base}${path}`, {
      method: "POST",
      headers: { authorization: auth, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(10_000),
    });

  return {
    kind: "verify",
    name: "twilio",
    async start(to) {
      const res = await post("/Verifications", { To: to, Channel: "sms" });
      if (!res.ok) throw new Error(`Twilio Verify start failed with HTTP ${res.status}`);
    },
    async check(to, code) {
      const res = await post("/VerificationCheck", { To: to, Code: code });
      // 404: no pending verification (expired, already approved or too many attempts).
      if (res.status === 404) return false;
      if (!res.ok) throw new Error(`Twilio Verify check failed with HTTP ${res.status}`);
      const body = (await res.json()) as { status?: string };
      return body.status === "approved";
    },
  };
}

export function createSmsChannel(cfg: Config["sms"], print: (line: string) => void): SmsChannel | null {
  if (cfg.driver === "console") return createConsoleSms(print);
  if (cfg.driver === "twilio") return createTwilioVerify(cfg);
  return null;
}
