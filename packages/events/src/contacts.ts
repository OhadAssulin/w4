// Contact discovery hashing, shared by clients and the API so both build the
// exact same input string. Same scheme as Matrix identity servers (v2 lookup):
//
//   hash = base64url(sha256(`${address} ${medium} ${pepper}`)), unpadded
//
// - medium "email":  address is the trimmed, lower-cased email
// - medium "msisdn": address is the E.164 number without the leading "+",
//                    e.g. "+1 (415) 555-0100" -> "14155550100"
// The pepper comes from GET /contacts/pepper.
import { z } from "zod";

export const ContactMedium = z.enum(["email", "msisdn"]);
export type ContactMedium = z.infer<typeof ContactMedium>;

export const normaliseContactEmail = (email: string) => email.trim().toLowerCase();

/** "+14155550100" -> "14155550100". Expects an E.164 number. */
export const msisdnFromE164 = (e164: string) => e164.trim().replace(/^\+/, "");

/** The string to sha256 for one contact. */
export const contactHashInput = (address: string, medium: ContactMedium, pepper: string) =>
  `${address} ${medium} ${pepper}`;
