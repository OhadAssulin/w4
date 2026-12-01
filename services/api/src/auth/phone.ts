// Phone numbers: normalise to E.164 and mask for logs.
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/**
 * Normalises an international phone number ("+44 7911 123456", "0044…")
 * to E.164 ("+447911123456"). Returns null if it isn't a valid number.
 */
export function normalisePhone(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, "");
  const international = compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
  if (!/^\+[1-9]\d{6,14}$/.test(international)) return null;
  const parsed = parsePhoneNumberFromString(international);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/** "+14155550100" -> "+1…0100" (dev logs only). */
export const maskPhone = (e164: string) => `${e164.slice(0, 2)}…${e164.slice(-4)}`;
