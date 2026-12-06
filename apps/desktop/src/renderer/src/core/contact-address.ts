// What was typed, as a contact to look for: an email address or a phone number. Pure (unit tested).
import { msisdnFromE164, normaliseContactEmail, type ContactMedium } from "@w4/events";

/** What was typed, as a contact: an email address or a phone number (with its country code). */
export function asContact(input: string): { address: string; medium: ContactMedium } | null {
  const t = input.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t)) return { address: normaliseContactEmail(t), medium: "email" };
  const digits = t.replace(/[\s().-]/g, "");
  if (/^\+?\d{7,15}$/.test(digits)) return { address: msisdnFromE164(digits), medium: "msisdn" };
  return null;
}

